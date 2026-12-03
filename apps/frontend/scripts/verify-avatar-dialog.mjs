import { verifyLandingPause } from './a11y/display-modes.mjs';
import { verifyVisualAccess } from './a11y/visual.mjs';
import { scanAccessibility, finishAccessibility } from './a11y/scan.mjs';
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { pickOption } from './select-control.mjs';
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: ['--no-sandbox'],
});
const appUrl = process.env.DEVUP_APP_URL || 'http://localhost:5182';
const entryContext = await browser.newContext({
  ignoreHTTPSErrors: process.env.DEVUP_ALLOW_SELF_SIGNED === '1',
});
const page = await entryContext.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const uid = '22222222-2222-4222-8222-222222222222';
let theme = 'light';
const writes = [];
const workspaces = Array.from({ length: 22 }, (_, i) => ({
  id: 'workspace-' + i,
  ownerId: i % 2 ? uid : 'other',
  name: i === 0 ? 'Platform engineering with a longer workspace name' : 'Workspace ' + (i + 1),
  description: 'Design, development and collaboration',
  archivedAt: i === 21 ? '2026-11-01' : null,
}));
await page.addInitScript(() => sessionStorage.setItem('devup.access-token', 'entry-test-token'));
await page.route('**/api/**', async (route) => {
  const req = route.request(),
    path = new URL(req.url()).pathname.slice(5);
  const json = (body, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  if (req.method() !== 'GET') writes.push({ path, body: req.postDataJSON() });
  if (path === 'auth/profile')
    return json({
      id: uid,
      username: 'Alex Morgan',
      email: 'alex@example.test',
      emailVerified: false,
      avatarUrl: null,
      theme,
      createdAt: '2026-11-01',
    });
  if (path === 'workspaces') return json(workspaces);
  if (path.startsWith('notifications'))
    return json(path.includes('unread-count') ? { count: 0 } : []);
  if (path === 'auth/register') return json({ id: uid });
  if (path === 'auth/login')
    return json({ twoFactorRequired: true, twoFactorToken: 'challenge-token' });
  if (path === 'auth/login/2fa') return json({ message: 'Invalid verification code' }, 400);
  if (path === 'auth/password-reset/request' || path === 'auth/email-verification/request')
    return json({ ok: true });
  if (path === 'auth/email-verification/confirm')
    return json({ message: 'Invalid verification code' }, 400);
  return json([]);
});
await fs.mkdir('/tmp/devup-entry-artifacts', { recursive: true });

try {
  const imageBody = await fs.readFile(
    new URL('../public/avatars/portrait-1-light.png', import.meta.url),
  );
  await page.route('https://avatar.example.test/**', (route) =>
    route.request().url().endsWith('/broken.png')
      ? route.fulfill({ status: 404, body: '' })
      : route.fulfill({ contentType: 'image/png', body: imageBody }),
  );
  for (const mode of ['light', 'dark']) {
    theme = mode;
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 720 });
      await page.goto(appUrl + '/onboarding');
      const preset = page.getByRole('button', { name: 'Portrait 2', exact: true });
      const opener = page.getByRole('button', { name: 'Use your own image', exact: true });
      await preset.click();
      await opener.click();
      const dialog = page.getByRole('dialog');
      const confirm = dialog.getByRole('button', { name: 'Use this image', exact: true });
      await dialog.waitFor();
      assert.equal(await confirm.isDisabled(), true);
      const input = dialog.getByRole('textbox', { name: 'Image URL', exact: true });
      await input.fill('http://avatar.example.test/test.png');
      assert.equal(await confirm.isDisabled(), true);
      await input.fill('https://avatar.example.test/broken.png');
      await dialog
        .getByText('The image preview couldn’t load. Check the URL or choose a file.')
        .waitFor();
      assert.equal(await confirm.isDisabled(), true);
      await input.fill('https://avatar.example.test/test.png');
      await confirm.waitFor({ state: 'visible' });
      await page.waitForFunction(
        () =>
          ![...document.querySelectorAll('dialog button')].find(
            (b) => b.textContent === 'Use this image',
          )?.disabled,
      );
      await page.screenshot({
        path: `/tmp/devup-entry-artifacts/avatar-dialog-${mode}-${width}.png`,
        fullPage: true,
      });
      const bounds = await dialog.boundingBox();
      assert.ok(
        bounds.x >= 0 &&
          bounds.x + bounds.width <= width &&
          bounds.y >= 0 &&
          bounds.y + bounds.height <= 721,
      );
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      assert.equal(await preset.getAttribute('aria-pressed'), 'true');
      await opener.click();
      await dialog
        .locator('input[type=file]')
        .setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: imageBody });
      await page.waitForFunction(
        () =>
          ![...document.querySelectorAll('dialog button')].find(
            (b) => b.textContent === 'Use this image',
          )?.disabled,
      );
      await confirm.click();
      await dialog.waitFor({ state: 'hidden' });
      assert.equal(await opener.getAttribute('aria-pressed'), 'true');
      assert.ok(
        (await page.locator('.entry-avatar-preview__image img').getAttribute('src')).startsWith(
          'data:image/jpeg',
        ),
      );
      await opener.click();
      await input.fill('https://avatar.example.test/test.png');
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      assert.equal(await opener.evaluate((el) => el === document.activeElement), true);
      assert.ok(
        (await page.locator('.entry-avatar-preview__image img').getAttribute('src')).startsWith(
          'data:image/jpeg',
        ),
      );
      await opener.click();
      await input.fill('https://avatar.example.test/test.png');
      await page.waitForFunction(
        () =>
          ![...document.querySelectorAll('dialog button')].find(
            (b) => b.textContent === 'Use this image',
          )?.disabled,
      );
      await confirm.click();
      assert.equal(
        await page.locator('.entry-avatar-preview__image img').getAttribute('src'),
        'https://avatar.example.test/test.png',
      );
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    'Avatar dialog passed: light/dark desktop/mobile, invalid and broken URLs, file preview, confirm, cancel, Escape and focus restoration.',
  );
} finally {
  await browser.close();
}
