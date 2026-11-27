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
const page = await browser.newPage({
  ignoreHTTPSErrors: process.env.DEVUP_ALLOW_SELF_SIGNED === '1',
});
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
  if (process.env.ENTRY_FR_ONLY === '1') {
    await page.addInitScript(() => localStorage.setItem('devup.language', 'fr'));
    const headings = {
      '/login': 'Bon retour',
      '/register': 'Rejoignez DevUP',
      '/forgot-password': 'Réinitialisez votre mot de passe',
      '/verify-email': 'Vérifiez votre adresse e-mail',
      '/onboarding': 'Choisissez votre avatar',
      '/onboarding/email': 'Vérifiez votre adresse e-mail',
    };
    for (const width of [1440, 390, 320])
      for (const mode of ['light', 'dark']) {
        theme = mode;
        await page.setViewportSize({ width, height: width < 400 ? 568 : 900 });
        for (const [route, heading] of Object.entries(headings)) {
          await page.goto(appUrl + route);
          await page.getByRole('heading', { name: heading, exact: true }).waitFor();
          await page.locator('.entry-experience[data-theme=' + mode + ']').waitFor();
          assert.equal(await page.evaluate(() => document.documentElement.lang), 'fr');
          assert.equal(await page.locator('.entry-experience').getAttribute('lang'), 'fr');
          assert.ok(
            await page.evaluate(
              () =>
                document.documentElement.scrollWidth <= innerWidth + 1 &&
                document.documentElement.scrollHeight <= innerHeight + 1,
            ),
            route + ' French fits viewport',
          );
          await page.screenshot({
            path: `/tmp/devup-entry-artifacts/fr-${route.slice(1).replaceAll('/', '-')}-${mode}-${width}.png`,
            fullPage: true,
          });
        }
      }
    await page.goto(appUrl + '/login');
    await page.locator('#auth-email').fill('not-an-email');
    await page.locator('#auth-password').fill('correct-password');
    await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
    assert.equal(
      await page.locator('#auth-email').evaluate((el) => el.validationMessage),
      'Saisissez une adresse e-mail valide.',
    );
    await page.locator('#auth-email').fill('alex@example.test');
    await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
    await page.getByRole('heading', { name: 'Vérifiez votre connexion', exact: true }).waitFor();
    await page.getByRole('textbox', { name: 'Chiffre 1 sur 6', exact: true }).fill('123456');
    await page
      .getByRole('alert')
      .filter({ hasText: 'Code de vérification incorrect ou expiré' })
      .waitFor();
    assert.deepEqual(writes.find((x) => x.path === 'auth/login/2fa').body, {
      twoFactorToken: 'challenge-token',
      code: '123456',
    });
    await page.goto(appUrl + '/register');
    await page.locator('#auth-username').fill('alexdev');
    await page.locator('#auth-email').fill('alex@example.test');
    await page.locator('#auth-password').fill('correct-password');
    await page.getByRole('button', { name: 'Créer un compte', exact: true }).click();
    await page.getByRole('heading', { name: 'Compte créé !', exact: true }).first().waitFor();
    await page.goto(appUrl + '/onboarding');
    await page.getByRole('button', { name: 'Utiliser votre propre image', exact: true }).click();
    await page
      .getByRole('textbox', { name: 'URL de l’image', exact: true })
      .fill('http://example.test/avatar.png');
    await page.getByRole('button', { name: 'Enregistrer et continuer', exact: true }).click();
    await page
      .getByRole('alert')
      .filter({ hasText: 'Saisissez une URL d’image en HTTPS.' })
      .waitFor();
    await page.getByRole('button', { name: 'Portrait 2', exact: true }).click();
    await page.getByRole('button', { name: 'Enregistrer et continuer', exact: true }).click();
    await page.waitForURL('**/onboarding/email**');
    assert.ok(
      writes.some((x) => x.path === 'users/' + uid && x.body.avatarUrl === '/team/chat.jpg'),
    );
    await page.goto(appUrl + '/verify-email');
    await page.getByRole('textbox', { name: 'Chiffre 1 sur 6', exact: true }).fill('123456');
    await page.getByRole('button', { name: 'Vérifier l’adresse e-mail', exact: true }).click();
    await page
      .getByRole('alert')
      .filter({ hasText: 'Code de vérification incorrect ou expiré. Réessayez.' })
      .waitFor();
    await pickOption(page, page.getByRole('combobox', { name: 'Langue', exact: true }), 'en');
    await page
      .getByRole('alert')
      .filter({ hasText: 'Invalid or expired verification code. Try again.' })
      .waitFor();
    assert.equal(
      await page.locator('.otp-box').first().inputValue(),
      '1',
      'Language switching preserves code input',
    );
    await page.goto(appUrl + '/forgot-password');
    await page
      .getByRole('textbox', { name: 'Adresse e-mail du compte', exact: true })
      .fill('alex@example.test');
    await page
      .getByRole('button', { name: 'Envoyer le code de récupération', exact: true })
      .click();
    await page
      .getByRole('heading', { name: 'Créez un nouveau mot de passe', exact: true })
      .waitFor();
    await page.locator('#new-password').fill('new-password');
    await page.locator('#confirm-password').fill('different-password');
    assert.ok(
      await page.getByText('Les mots de passe ne correspondent pas', { exact: true }).isVisible(),
    );
    await page.locator('#confirm-password').fill('new-password');
    await page.getByRole('textbox', { name: 'Chiffre 1 sur 6', exact: true }).fill('123456');
    await page.getByRole('button', { name: 'Mettre à jour le mot de passe', exact: true }).click();
    await page.getByRole('heading', { name: 'Réinitialisation terminée', exact: true }).waitFor();
    assert.ok(
      writes.some(
        (x) => x.path === 'auth/password-reset/confirm' && x.body.newPassword === 'new-password',
      ),
    );
    assert.ok(
      writes.every((x) => !('language' in x.body)),
      'No unsupported language profile field is sent',
    );
    assert.deepEqual(errors, []);
    console.log(
      'French auth passed: 36 theme/viewport views, login/2FA, registration, native validation, avatar saving, verification errors, language switch, recovery, unchanged API payloads.',
    );
    await browser.close();
    process.exit(0);
  }
  for (const width of [1440, 390])
    for (const mode of ['light', 'dark']) {
      theme = mode;
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      for (const route of [
        '/login',
        '/register',
        '/forgot-password',
        '/verify-email',
        '/onboarding',
        '/onboarding/email',
        '/join-workspace',
        '/workspaces',
      ]) {
        await page.goto(appUrl + route);
        await page.locator('.entry-experience[data-theme="' + mode + '"]').waitFor();
        await page.waitForTimeout(180);
        if (route === '/workspaces')
          assert.equal(
            await page.locator('.auth-page').evaluate((el) => getComputedStyle(el).backgroundColor),
            mode === 'dark' ? 'rgb(17, 18, 20)' : 'rgb(248, 249, 252)',
          );
        assert.ok(
          await page.evaluate(
            () =>
              document.documentElement.scrollHeight <= innerHeight + 1 &&
              document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          route + ' fits viewport',
        );
        const heading = page.locator('h1');
        assert.ok(await heading.isVisible(), route + ' has heading');
        await page.screenshot({
          path: `/tmp/devup-entry-artifacts/${route.slice(1).replaceAll('/', '-')}-${mode}-${width}.png`,
          fullPage: true,
        });
      }
    }
  await page.goto(appUrl + '/workspaces');
  await page.locator('.workspace-picker-list').first().waitFor();
  await page.getByRole('searchbox').fill('Workspace 5');
  assert.equal(await page.locator('.workspace-picker-card').count(), 1);
  await page.getByRole('searchbox').fill('no match');
  assert.ok(await page.getByRole('status').filter({ hasText: 'No workspaces match' }).isVisible());
  await page.getByRole('searchbox').fill('');
  assert.ok(
    await page
      .locator('.workspace-picker-results')
      .evaluate((el) => el.scrollHeight > el.clientHeight),
    'Long workspace list scrolls internally',
  );
  await page.getByRole('button', { name: 'Create workspace', exact: true }).click();
  await page.getByRole('dialog').waitFor();
  assert.ok(await page.getByRole('textbox', { name: 'Workspace name' }).isVisible());
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog').count(), 0);
  await page.locator('.workspace-picker-card-menu summary').first().click();
  assert.ok(
    await page.getByRole('button', { name: 'Leave workspace', exact: true }).first().isVisible(),
  );
  await page.locator('.workspace-picker-card-menu summary').first().click();
  await page.getByRole('radio', { name: 'Light theme', exact: true }).check();
  await page.locator('.entry-experience[data-theme=light]').waitFor();
  await page.getByRole('radio', { name: 'Dark theme', exact: true }).check();
  await page.locator('.entry-experience[data-theme=dark]').waitFor();
  await page.goto(appUrl + '/login');
  await page.locator('#auth-email').fill('alex@example.test');
  await page.locator('#auth-password').fill('correct-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('heading', { name: 'Verify your sign-in' }).waitFor();
  await page.screenshot({
    path: '/tmp/devup-entry-artifacts/two-factor-dark-390.png',
    fullPage: true,
  });
  await page.goto(appUrl + '/onboarding');
  await page.getByRole('button', { name: 'Portrait 2', exact: true }).click();
  assert.equal(await page.getByAltText('Selected avatar').getAttribute('src'), '/team/chat.jpg');
  await page.getByRole('button', { name: 'Use your own image' }).click();
  await page.getByRole('textbox', { name: 'Image URL' }).fill('https://example.test/avatar.png');
  await page.screenshot({
    path: '/tmp/devup-entry-artifacts/avatar-custom-dark-390.png',
    fullPage: true,
  });
  await page.goto(appUrl + '/forgot-password');
  await page.getByRole('textbox', { name: 'Account email address' }).fill('alex@example.test');
  await page.getByRole('button', { name: 'Send reset code' }).click();
  await page.getByRole('heading', { name: 'Create new password' }).waitFor();
  await page.screenshot({
    path: '/tmp/devup-entry-artifacts/password-reset-dark-390.png',
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 568 });
  for (const route of ['/register', '/onboarding', '/onboarding/email', '/workspaces']) {
    await page.goto(appUrl + route);
    await page.locator('h1').waitFor();
    await page.waitForTimeout(100);
    assert.ok(
      await page.evaluate(
        () =>
          document.documentElement.scrollHeight <= innerHeight + 1 &&
          document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      route + ' fits short viewport',
    );
    const scrollRegion = route === '/workspaces' ? '.workspace-picker-results' : '.auth-shell';
    await page.locator(scrollRegion).evaluate((el) => (el.scrollTop = el.scrollHeight));
    await page.screenshot({
      path: `/tmp/devup-entry-artifacts/short-${route.slice(1).replaceAll('/', '-')}.png`,
      fullPage: true,
    });
  }
  await page.getByRole('button', { name: 'Notifications', exact: true }).click();
  await page.locator('.wu-inbox:popover-open').waitFor();
  assert.equal(
    await page.locator('.wu-inbox').evaluate((el) => getComputedStyle(el).backgroundColor),
    'rgb(40, 42, 48)',
  );
  await page.screenshot({
    path: '/tmp/devup-entry-artifacts/notifications-dark-short.png',
    fullPage: true,
  });
  await page.keyboard.press('Escape');
  assert.deepEqual(errors, []);
  assert.ok(writes.some((x) => x.path === 'auth/login' && x.body.email === 'alex@example.test'));
  console.log(
    'Passed: 32 light/dark desktop/mobile entry views, contained workspace search/list, create dialog, appearance switching, 2FA transition, avatar selection and recovery transition.',
  );
} finally {
  await browser.close();
}
