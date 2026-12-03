import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: ['--no-sandbox'],
  ignoreDefaultArgs: ['--disable-back-forward-cache'],
});
const base = process.env.DEVUP_APP_URL || 'http://127.0.0.1:5182';
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const requests = [];
  await page.addInitScript(() => {
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) sessionStorage.setItem('fixture.bfcache-restored', 'yes');
    });
  });
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const token = request.headers().authorization?.replace('Bearer ', '');
    const json = (body) =>
      route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    if (path === '/api/auth/profile') {
      requests.push(token);
      return json({
        id: token,
        username: token === 'account-a' ? 'Alice' : 'Bob',
        email: token + '@example.test',
        emailVerified: token === 'account-a',
      });
    }
    if (path.endsWith('email-verification/request'))
      return json({ status: 'sent', retryAfterSeconds: 60 });
    if (path.includes('unread-count')) return json({ count: 0 });
    return json([]);
  });
  await page.goto(base + '/');
  await page.evaluate(() => {
    sessionStorage.setItem('devup.access-token', 'account-a');
    localStorage.setItem('devup.device-theme', 'dark');
    localStorage.setItem('devup.language', 'en');
  });
  for (const path of ['/onboarding/email', '/verify-email']) {
    await page.evaluate(() => sessionStorage.setItem('devup.access-token', 'account-a'));
    await page.goto(base + path);
    await page.getByRole('heading', { name: 'Email verified', exact: true }).waitFor();
    await page.goto(base + '/workspaces');
    await page.evaluate(() => sessionStorage.setItem('devup.access-token', 'account-b'));
    await page.goBack();
    await page.getByRole('heading', { name: 'Verify your email', exact: true }).waitFor();
    await page
      .getByText(/account-b@example.test/)
      .first()
      .waitFor();
    assert.equal(
      await page.getByRole('heading', { name: 'Email verified', exact: true }).count(),
      0,
    );
    assert.equal(await page.locator('.entry-experience').getAttribute('data-theme'), 'dark');
    // Exercise restoration explicitly as well, even on browsers which bypass BFCache.
    const before = requests.length;
    await page.evaluate(() =>
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })),
    );
    assert.equal(await page.locator('#root').evaluate((el) => el.hidden), true);
    await page.evaluate(() =>
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })),
    );
    await page.getByRole('heading', { name: 'Verify your email', exact: true }).waitFor();
    await page
      .getByText(/account-b@example.test/)
      .first()
      .waitFor();
    assert(requests.length > before, 'Restoration reloads current account data');
  }
  await page.evaluate(() => {
    sessionStorage.removeItem('devup.access-token');
    window.dispatchEvent(new Event('focus'));
  });
  await page.getByRole('link', { name: 'Sign in to verify', exact: true }).waitFor();
  await page.goto(base + '/onboarding/email');
  await page.waitForURL(/\/login/);
  assert.equal(await page.getByText('account-b@example.test', { exact: true }).count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('devup.device-theme')), 'dark');
  console.log(
    'Session history passed: verified A to unverified B, Back navigation on both verification routes, restored snapshots hidden/reloaded, logout guard, device theme retained.',
  );
  await context.close();
} finally {
  await browser.close();
}
