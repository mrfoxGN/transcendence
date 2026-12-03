import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: ['--no-sandbox'],
});
const base = process.env.DEVUP_APP_URL || 'http://127.0.0.1:5182';
const token =
  'fixture.' +
  Buffer.from(JSON.stringify({ sub: 'theme-user' })).toString('base64url') +
  '.signature';
try {
  const context = await browser.newContext({ colorScheme: 'light' });
  const page = await context.newPage();
  let theme = 'dark';
  let fail = false;
  const writes = [];
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.slice(5);
    const profile = () => ({
      id: 'theme-user',
      username: 'Alex',
      email: 'alex@example.test',
      emailVerified: true,
      avatarUrl: null,
      theme,
    });
    if (path === 'users/theme-user' && request.method() === 'PATCH') {
      writes.push(request.postDataJSON());
      if (fail)
        return route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Unavailable' }),
        });
      theme = request.postDataJSON().theme;
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(profile()) });
    }
    return route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify(
        path === 'auth/profile' ? profile() : path.includes('unread-count') ? { count: 0 } : [],
      ),
    });
  });
  await page.goto(base + '/login');
  assert.equal(await page.locator('.entry-experience').getAttribute('data-theme'), 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForFunction(
    () => document.querySelector('.entry-experience')?.dataset.theme === 'dark',
  );
  await page.emulateMedia({ colorScheme: 'light' });
  await page.evaluate((token) => {
    localStorage.setItem('devup.device-theme', 'light');
    sessionStorage.setItem('devup.access-token', token);
  }, token);
  await page.goto(base + '/workspaces');
  await page.waitForFunction(
    () => document.querySelector('.entry-experience')?.getAttribute('data-theme') === 'light',
  );
  assert.equal(
    await page.evaluate(() => localStorage.getItem('devup.device-theme')),
    'light',
    'An account profile must not overwrite the device theme',
  );
  await page.evaluate(() => sessionStorage.removeItem('devup.access-token'));
  await page.goto(base + '/login');
  assert.equal(
    await page.locator('.entry-experience').getAttribute('data-theme'),
    'light',
    'Logout keeps the device theme',
  );
  await page.evaluate((token) => sessionStorage.setItem('devup.access-token', token), token);
  await page.goto(base + '/workspaces');
  await page.locator('label:has(input[name=entry-theme][value=dark])').click();
  await page.waitForFunction(
    () => document.querySelector('.entry-experience')?.dataset.theme === 'dark',
  );
  await page.locator('input[name=entry-theme][value=light]').waitFor({ state: 'attached' });
  await page.waitForFunction(
    () => !document.querySelector('input[name=entry-theme][value=light]').disabled,
  );
  await page.locator('label:has(input[name=entry-theme][value=light])').click();
  await page.waitForFunction(
    () => document.querySelector('.entry-experience')?.getAttribute('data-theme') === 'light',
  );
  assert.deepEqual(writes.at(-1), { theme: 'light' });
  assert.equal(theme, 'light', 'Signed-in entry changes persist through the profile API');
  fail = true;
  await page.locator('label:has(input[name=entry-theme][value=dark])').click();
  await page.getByText('Could not save the theme. Try again.', { exact: true }).first().waitFor();
  assert.equal(
    await page.locator('.entry-experience').getAttribute('data-theme'),
    'light',
    'A rejected theme save leaves appearance unchanged',
  );
  await page.evaluate(() => sessionStorage.removeItem('devup.access-token'));
  await page.goto(base + '/login');
  assert.equal(await page.locator('.entry-experience').getAttribute('data-theme'), 'light');
  await page.locator('label:has(input[name=entry-theme][value=system])').click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForFunction(
    () => document.querySelector('.entry-experience')?.getAttribute('data-theme') === 'dark',
  );
  assert.equal(await page.evaluate(() => localStorage.getItem('devup.device-theme')), 'system');
  await page.goto(base + '/');
  assert.equal(await page.locator('.landing').getAttribute('data-theme'), 'light');
  assert.equal(await page.evaluate(() => document.documentElement.style.colorScheme), 'light');
  assert.equal(await page.evaluate(() => localStorage.getItem('devup.device-theme')), 'system');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForFunction(() => document.querySelector('.landing')?.dataset.theme === 'light');
  await page.evaluate((token) => sessionStorage.setItem('devup.access-token', token), token);
  await page.goto(base + '/workspaces/theme-workspace');
  await page.waitForFunction(
    () => document.querySelector('.workspace-app')?.dataset.theme === 'light',
  );
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForFunction(
    () => document.querySelector('.workspace-app')?.dataset.theme === 'dark',
  );
  assert.deepEqual(errors, []);
  await context.close();
  console.log(
    'Theme session passed: device theme isolation, logout/login continuity, signed-in persistence, failed-save recovery and system preference.',
  );
} finally {
  await browser.close();
}
