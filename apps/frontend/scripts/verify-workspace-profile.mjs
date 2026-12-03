import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: ['--no-sandbox'],
});
const base = process.env.DEVUP_APP_URL || 'http://127.0.0.1:5182';
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({
      viewport: { width: theme === 'dark' ? 390 : 1440, height: 844 },
    });
    const page = await context.newPage();
    const errors = [];
    const writes = [];
    let fail = false;
    let profile = {
      id: '22222222-2222-4222-8222-222222222222',
      username: 'Alex Morgan',
      email: 'alex@example.test',
      emailVerified: true,
      avatarUrl: '/devup.svg',
      theme,
    };
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => sessionStorage.setItem('devup.access-token', 'profile-fixture'));
    await page.route('**/api/**', async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.slice(5);
      const json = (body, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (path === 'auth/profile') return json(profile);
      if (path === 'users/' + profile.id && request.method() === 'PATCH') {
        const changes = request.postDataJSON();
        assert.ok(
          Object.keys(changes).every((key) =>
            ['username', 'avatarUrl', 'avatarImage'].includes(key),
          ),
        );
        writes.push(changes);
        if (fail) return json({ message: 'Username already taken.' }, 400);
        profile = { ...profile, ...changes };
        return json(profile);
      }
      if (path.includes('unread-count')) return json({ count: 0 });
      if (path === 'workspaces' || path.startsWith('notifications')) return json([]);
      throw new Error('Unexpected API: ' + request.method() + ' ' + path);
    });
    await page.goto(base + '/workspaces');
    const opener = page.getByRole('button', { name: 'Edit profile', exact: true });
    await opener.click();
    const dialog = page.getByRole('dialog', { name: 'Edit profile', exact: true });
    await dialog.getByRole('heading', { name: 'Your profile', exact: true }).waitFor();
    assert.equal(
      await dialog.locator('input').count(),
      1,
      'Only username is editable; email remains read-only',
    );
    assert.equal(
      await dialog.getByRole('button', { name: /password|two-factor|theme/i }).count(),
      0,
    );
    await dialog.getByLabel('Username', { exact: true }).fill('Alex Updated');
    await dialog.getByRole('button', { name: 'Save username', exact: true }).click();
    await opener.filter({ hasText: 'Alex Updated' }).waitFor();
    assert.deepEqual(writes.at(-1), { username: 'Alex Updated' });
    await dialog.getByRole('button', { name: 'Remove avatar', exact: true }).click();
    await dialog
      .getByRole('button', { name: 'Remove avatar', exact: true })
      .waitFor({ state: 'hidden' });
    assert.deepEqual(writes.at(-1), { avatarUrl: null });
    assert.equal(await page.locator('.workspace-hub-account-avatar img').count(), 0);
    await dialog.getByRole('button', { name: 'Change avatar', exact: true }).click();
    await dialog.locator('.avatar-choice').first().click();
    await dialog.getByRole('button', { name: 'Save avatar', exact: true }).click();
    await dialog.getByRole('button', { name: 'Remove avatar', exact: true }).waitFor();
    assert.ok(writes.at(-1).avatarUrl.startsWith('/avatars/'));
    fail = true;
    await dialog.getByLabel('Username', { exact: true }).fill('Already Taken');
    await dialog.getByRole('button', { name: 'Save username', exact: true }).click();
    await dialog.locator('p[role=alert]').waitFor();
    assert.equal(
      await dialog.getByLabel('Username', { exact: true }).inputValue(),
      'Already Taken',
    );
    const bounds = await dialog.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= page.viewportSize().width + 1);
    assert.equal(await dialog.evaluate((node) => node.scrollWidth > node.clientWidth + 1), false);
    assert.equal(
      await dialog.evaluate((node) => getComputedStyle(node).backgroundColor),
      theme === 'dark' ? 'rgb(27, 28, 32)' : 'rgb(255, 255, 255)',
    );
    await page.screenshot({ path: '/tmp/workspace-profile-' + theme + '.png' });
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.deepEqual(errors, []);
    await context.close();
  }
  const verificationContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const verificationPage = await verificationContext.newPage();
  let verificationProfile = {
    id: 'verify-user',
    username: 'Alex',
    email: 'alex@example.test',
    emailVerified: false,
    avatarUrl: null,
    theme: 'dark',
  };
  let sends = 0;
  let confirmations = 0;
  await verificationPage.addInitScript(() =>
    sessionStorage.setItem('devup.access-token', 'verification-profile-fixture'),
  );
  await verificationPage.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname.slice(5);
    let result = [];
    if (path === 'auth/profile') result = verificationProfile;
    if (path === 'auth/email-verification/request') {
      sends++;
      result = { status: 'sent', retryAfterSeconds: 60 };
    }
    if (path === 'auth/email-verification/confirm') {
      assert.deepEqual(route.request().postDataJSON(), { code: '123456' });
      confirmations++;
      verificationProfile = { ...verificationProfile, emailVerified: true };
      result = {};
    }
    if (path.includes('unread-count')) result = { count: 0 };
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(result) });
  });
  await verificationPage.goto(base + '/workspaces');
  await verificationPage.getByRole('button', { name: 'Edit profile', exact: true }).click();
  await verificationPage
    .getByRole('dialog')
    .getByRole('button', { name: 'Verify email', exact: true })
    .click();
  await verificationPage.getByRole('timer').waitFor();
  assert.equal(sends, 1);
  await verificationPage.locator('.otp-box').first().fill('123456');
  await verificationPage
    .getByRole('dialog')
    .getByRole('button', { name: 'Verify email', exact: true })
    .click();
  await verificationPage.getByRole('dialog', { name: 'Edit profile', exact: true }).waitFor();
  assert.equal(confirmations, 1);
  await verificationPage.getByRole('dialog').getByText('Verified', { exact: true }).waitFor();
  assert.equal(
    await verificationPage
      .getByRole('dialog')
      .getByRole('button', { name: 'Verify email', exact: true })
      .count(),
    0,
  );
  await verificationContext.close();
  console.log(
    'Shared profile passed: identity fields, username update, avatar removal/selection, immediate account update, error recovery, light/dark, desktop/mobile, and Escape.',
  );
} finally {
  await browser.close();
}
