import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: ['--no-sandbox'],
});
const base = process.env.DEVUP_APP_URL || 'http://127.0.0.1:5182';
try {
  for (const mode of ['verification', 'profile', 'reset', 'two-factor']) {
    for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({
        viewport: { width: theme === 'dark' ? 390 : 1440, height: 900 },
      });
      const page = await context.newPage();
      const errors = [];
      let requests = 0;
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(
        ({ theme, authenticated }) => {
          localStorage.setItem('devup.entry-theme', theme);
          if (authenticated) sessionStorage.setItem('devup.access-token', 'resend-fixture');
        },
        { theme, authenticated: mode === 'verification' || mode === 'profile' },
      );
      await page.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname.slice(5);
        const json = (data, status = 200) =>
          route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
        if (path === 'auth/profile')
          return json({
            id: 'u1',
            username: 'Alex',
            email: 'alex@example.test',
            emailVerified: false,
            avatarUrl: null,
            theme,
          });
        if (path === 'auth/login')
          return json({ twoFactorRequired: true, twoFactorToken: 'challenge-fixture' });
        if (
          [
            'auth/email-verification/request',
            'auth/password-reset/request',
            'auth/login/2fa/resend',
          ].includes(path)
        ) {
          requests++;
          const failure = mode === 'reset' ? requests === 2 : requests === 1;
          return failure
            ? json({ code: 'EMAIL_SEND_FAILED', message: 'Could not send email' }, 503)
            : json(
                path === 'auth/email-verification/request'
                  ? { status: 'sent', retryAfterSeconds: 60 }
                  : {},
              );
        }
        return json(path.includes('unread-count') ? { count: 0 } : []);
      });
      if (mode === 'verification') await page.goto(base + '/verify-email');
      if (mode === 'profile') {
        await page.goto(base + '/workspaces');
        await page.getByRole('button', { name: 'Edit profile', exact: true }).click();
        await page
          .getByRole('dialog')
          .getByRole('button', { name: 'Verify email', exact: true })
          .click();
      }
      if (mode === 'reset') {
        await page.goto(base + '/forgot-password');
        await page.locator('input[type=email]').fill('alex@example.test');
        await page.getByRole('button', { name: 'Send reset code', exact: true }).click();
        await page.getByRole('button', { name: 'Resend code', exact: true }).click();
      }
      if (mode === 'two-factor') {
        await page.goto(base + '/login');
        await page.locator('input[type=email]').fill('alex@example.test');
        await page.locator('input[type=password]').fill('FixturePassword123!');
        await page.getByRole('button', { name: 'Sign in', exact: true }).click();
        await page.getByRole('button', { name: 'Resend code', exact: true }).click();
      }
      const alert = page.locator('.auth-alert--error');
      await alert.waitFor();
      assert.equal(await alert.count(), 1, mode + ': one error banner');
      assert.equal(
        await page.locator('.resend-container [role=alert]').count(),
        0,
        'No duplicate error beside retry',
      );
      assert.ok(
        await alert.evaluate((node) => parseFloat(getComputedStyle(node).fontSize) <= 14),
        'Error typography is compact',
      );
      assert.equal(
        await page.getByText('Could not send the code. Please try again.', { exact: true }).count(),
        0,
      );
      await page.screenshot({ path: '/tmp/resend-' + mode + '-' + theme + '.png' });
      await page.getByRole('button', { name: 'Resend code', exact: true }).click();
      await page.getByRole('timer').waitFor();
      assert.equal(
        await page.locator('.auth-alert--error').count(),
        0,
        'Successful retry clears the error',
      );
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      );
      assert.deepEqual(errors, []);
      await context.close();
    }
  }
  console.log(
    'Resend feedback passed: verification page/profile dialog, password recovery and login 2FA; one banner, compact typography, retry recovery, light/dark and desktop/mobile.',
  );
} finally {
  await browser.close();
}
