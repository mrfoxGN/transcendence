import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: ['--no-sandbox'],
});
const base = process.env.DEVUP_APP_URL || 'http://127.0.0.1:5182';
try {
  for (const path of ['/onboarding/email', '/verify-email']) {
    const context = await browser.newContext();
    const page = await context.newPage();
    let sends = 0;
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() =>
      sessionStorage.setItem('devup.access-token', 'verification-fixture'),
    );
    await page.route('**/api/**', async (route) => {
      const endpoint = new URL(route.request().url()).pathname;
      if (endpoint.endsWith('/email-verification/request')) sends++;
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify(
          endpoint.endsWith('/auth/profile')
            ? {
                id: 'u1',
                username: 'Alex',
                email: 'alex@example.test',
                emailVerified: false,
                avatarUrl: '/devup.svg',
                theme: 'light',
              }
            : endpoint.endsWith('/email-verification/request')
              ? { status: 'sent', retryAfterSeconds: 60 }
              : {},
        ),
      });
    });
    await page.goto(base + path);
    await page.getByRole('timer').waitFor();
    assert.equal(sends, 1, 'Entering the page sends once, including StrictMode');
    await page
      .getByText('Verification email requested. Check your inbox and spam folder.', { exact: true })
      .waitFor();
    await page.reload();
    await page.getByRole('timer').waitFor();
    assert.equal(sends, 1, 'Reload during cooldown does not send again');
    await page.evaluate(() =>
      sessionStorage.setItem(
        'devup.email-verification.cooldown:' + encodeURIComponent('alex@example.test'),
        String(Date.now() - 1),
      ),
    );
    await page.reload();
    await page.getByRole('timer').waitFor();
    assert.equal(sends, 2, 'Re-entry after cooldown can request a fresh code');
    assert.deepEqual(errors, []);
    await context.close();
  }
  const context = await browser.newContext();
  const page = await context.newPage();
  let sends = 0;
  await page.addInitScript(() =>
    sessionStorage.setItem('devup.access-token', 'verification-error-fixture'),
  );
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/email-verification/request')) {
      sends++;
      return route.fulfill({
        status: sends === 1 ? 503 : 200,
        contentType: 'application/json',
        body: JSON.stringify(
          sends === 1 ? { code: 'EMAIL_SEND_FAILED' } : { status: 'sent', retryAfterSeconds: 60 },
        ),
      });
    }
    return route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify(
        path.endsWith('/auth/profile')
          ? {
              id: 'u1',
              username: 'Alex',
              email: 'alex@example.test',
              emailVerified: false,
              theme: 'dark',
            }
          : {},
      ),
    });
  });
  await page.goto(base + '/verify-email');
  await page.getByText('Could not send verification email. Try again.', { exact: true }).waitFor();
  assert.equal(sends, 1);
  assert.equal(
    await page
      .getByText('Verification email requested. Check your inbox and spam folder.', { exact: true })
      .count(),
    0,
    'Failure never claims delivery',
  );
  await page.getByRole('button', { name: 'Resend code', exact: true }).click();
  await page.getByRole('timer').waitFor();
  assert.equal(sends, 2, 'Manual retry remains available after failure');
  await context.close();
  console.log(
    'Verification auto-send passed: both entry pages, once-only request, reload cooldown, expired cooldown, truthful failure state, and manual retry.',
  );
} finally {
  await browser.close();
}
