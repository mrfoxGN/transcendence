import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { chromium } from '@playwright/test';
const exports = {};
vm.runInNewContext(
  ts.transpileModule(
    readFileSync(new URL('../src/shared/i18n/ui-messages.ts', import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } },
  ).outputText,
  { exports },
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: ['--no-sandbox'],
});
const base = process.env.DEVUP_APP_URL || 'http://127.0.0.1:5182';
const userId = '22222222-2222-4222-8222-222222222222';
const workspaceId = '11111111-1111-4111-8111-111111111111';
try {
  for (const language of ['en', 'fr', 'es'])
    for (const surface of ['picker', 'settings']) {
      const text = (key) =>
        language === 'en' ? key : exports.uiMessages[key][language === 'fr' ? 0 : 1];
      const context = await browser.newContext({
        viewport: { width: surface === 'picker' ? 390 : 1440, height: 900 },
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      let profile = {
        id: userId,
        username: 'Alex Morgan',
        email: 'old@example.test',
        emailVerified: true,
        avatarUrl: null,
        theme: 'system',
        isTwoFactorEnabled: false,
      };
      let deliveryFailure = false;
      const patches = [],
        sendTargets = [];
      await page.addInitScript(
        ({ language, surface }) => {
          sessionStorage.setItem('devup.access-token', 'email-fixture');
          localStorage.setItem('devup.language', language);
          localStorage.setItem('devup.device-theme', surface === 'picker' ? 'dark' : 'light');
        },
        { language, surface },
      );
      await page.route('**/api/**', async (route) => {
        const request = route.request(),
          path = new URL(request.url()).pathname;
        const json = (body, status = 200) =>
          route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
        if (path === '/api/auth/profile') return json(profile);
        if (path === '/api/users/' + userId && request.method() === 'PATCH') {
          const body = request.postDataJSON();
          patches.push(body);
          assert.deepEqual(Object.keys(body), ['email']);
          if (body.email === 'used@example.test')
            return json({ message: 'Email already exists' }, 409);
          profile = { ...profile, email: body.email, emailVerified: false };
          return json(profile);
        }
        if (path.endsWith('/email-verification/request')) {
          assert.equal(
            request.postData(),
            null,
            'Verification uses stored email, not a client-supplied target',
          );
          sendTargets.push(profile.email);
          return deliveryFailure
            ? json({ code: 'EMAIL_SEND_FAILED', message: 'Could not send verification email' }, 503)
            : json({ status: 'sent', retryAfterSeconds: 60 });
        }
        if (path.endsWith('/email-verification/confirm')) {
          if (request.postDataJSON().code !== '123456')
            return json({ message: 'Invalid verification code' }, 400);
          profile = { ...profile, emailVerified: true };
          return route.fulfill({ status: 204 });
        }
        const workspace = {
          id: workspaceId,
          name: 'Studio North',
          ownerId: userId,
          description: null,
          archivedAt: null,
          activeWipLimit: 5,
          reportingTimeZone: 'UTC',
        };
        if (path === '/api/workspaces') return json([workspace]);
        if (path === '/api/workspaces/' + workspaceId) return json(workspace);
        if (path.endsWith('/board'))
          return json({
            columns: [],
            boardColumns: [],
            activeCount: 0,
            activeWipLimit: 5,
            assigneesByTaskId: {},
          });
        if (path.endsWith('/members'))
          return json([{ userId, username: profile.username, isOwner: true, avatarUrl: null }]);
        if (path.includes('unread-count')) return json({ count: 0 });
        return json([]);
      });
      const path =
        surface === 'picker'
          ? '/workspaces'
          : '/workspaces/' + workspaceId + '?page=settings#profile';
      async function openProfile() {
        await page.goto(base + path);
        if (surface === 'picker')
          await page.getByRole('button', { name: text('Edit profile'), exact: true }).click();
        await page.locator('.wu-profile-email-field').waitFor();
      }
      await openProfile();
      const field = page.locator('.wu-profile-email-field');
      async function edit(email) {
        await field.getByRole('button', { name: text('Change email'), exact: true }).click();
        await field
          .getByRole('textbox', { name: text('New email address'), exact: true })
          .fill(email);
      }
      await edit('ignored@example.test');
      await field.getByRole('button', { name: text('Cancel'), exact: true }).click();
      assert.equal(patches.length, 0);
      assert.equal(sendTargets.length, 0);
      await edit('invalid');
      await field.getByRole('button', { name: text('Review change'), exact: true }).click();
      assert.equal(
        await field.locator('.wu-profile-email-confirm').count(),
        0,
        'Invalid email stays in editor',
      );
      await field.getByRole('textbox').fill('cancelled@example.test');
      await field.getByRole('button', { name: text('Review change'), exact: true }).click();
      await field.getByRole('button', { name: text('Cancel'), exact: true }).click();
      assert.equal(patches.length, 0);
      assert.equal(profile.email, 'old@example.test');
      if (language === 'en' && surface === 'picker') {
        await edit('used@example.test');
        await field.getByRole('button', { name: text('Review change'), exact: true }).click();
        await field.getByRole('button', { name: text('Confirm change'), exact: true }).click();
        await page.getByText('Email already exists', { exact: true }).first().waitFor();
        assert.equal(profile.email, 'old@example.test');
        assert.equal(sendTargets.length, 0);
        assert.equal(await field.locator('.wu-profile-email-confirm').count(), 1);
        await field.getByRole('button', { name: text('Edit'), exact: true }).click();
        assert.equal(await field.getByRole('textbox').inputValue(), 'used@example.test');
        deliveryFailure = true;
      } else await edit('new@example.test');
      await field.getByRole('textbox').fill('new@example.test');
      await field.getByRole('button', { name: text('Review change'), exact: true }).click();
      assert.equal(profile.email, 'old@example.test', 'Review never changes the active email');
      if (language === 'en')
        await page.screenshot({ path: '/tmp/profile-email-confirm-' + surface + '.png' });
      await field.getByRole('button', { name: text('Confirm change'), exact: true }).click();
      await page.locator('.otp-box').first().waitFor();
      assert.equal(profile.email, 'new@example.test');
      assert.equal(profile.emailVerified, false);
      assert.equal(patches.at(-1).email, 'new@example.test');
      if (deliveryFailure) {
        await page
          .getByText('Could not send verification email. Try again.', { exact: true })
          .waitFor();
        assert.equal(
          profile.email,
          'new@example.test',
          'Delivery failure does not pretend to roll back the saved email',
        );
        deliveryFailure = false;
        await page.locator('.resend-button').click();
      }
      await page.getByRole('timer').waitFor();
      await page
        .getByRole('heading', { name: text('Verify your new email'), exact: true })
        .waitFor();
      assert.equal(await page.locator('.auth-target-info').innerText(), 'new@example.test');
      const aligned = await page.locator('.verification-form').evaluate((form) => {
        const bounds = form.getBoundingClientRect();
        const submit = form.querySelector('.auth-submit').getBoundingClientRect();
        const back = form.querySelector('.verification-back').getBoundingClientRect();
        return (
          bounds.width <= 420 &&
          back.top - submit.bottom >= 15 &&
          Math.abs(back.left + back.width / 2 - (bounds.left + bounds.width / 2)) < 1
        );
      });
      assert.ok(aligned, 'Back action is centered within the compact form with a 16px gap');
      if (language === 'en')
        await page.screenshot({ path: '/tmp/email-verification-layout-' + surface + '.png' });
      assert(sendTargets.every((email) => email === 'new@example.test'));
      for (let i = 0; i < 6; i++) await page.locator('.otp-box').nth(i).fill('0');
      await page
        .locator('form.auth-form')
        .getByRole('button', { name: text('Confirm email address'), exact: true })
        .click();
      await page.locator('.auth-alert--error').first().waitFor();
      assert.equal(profile.emailVerified, false);
      for (let i = 0; i < 6; i++) await page.locator('.otp-box').nth(i).fill('123456'[i]);
      await page
        .locator('form.auth-form')
        .getByRole('button', { name: text('Confirm email address'), exact: true })
        .click();
      await page.locator('.wu-profile-hero-email .wu-pill--mint').waitFor();
      assert.equal(profile.emailVerified, true);
      assert.match(await page.locator('.wu-profile-hero-email').innerText(), /new@example.test/);
      await openProfile();
      await page.locator('.wu-profile-hero-email .wu-pill--mint').waitFor();
      assert.match(await page.locator('.wu-profile-hero-email').innerText(), /new@example.test/);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      );
      assert.deepEqual(errors, []);
      await context.close();
    }
  console.log(
    'Profile email change passed: both profile entry points, cancel before save, validation, explicit confirmation, duplicate-email rejection, immediate unverified update, delivery failure/retry, wrong/correct code, reload persistence, EN/FR/ES, light desktop and dark mobile.',
  );
} finally {
  await browser.close();
}
