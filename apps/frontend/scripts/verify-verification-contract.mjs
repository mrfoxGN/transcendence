import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: ['--no-sandbox'],
});
const base = process.env.DEVUP_APP_URL || 'http://127.0.0.1:5182';
const copies = {
  en: {
    sent: 'Verification email requested. Check your inbox and spam folder.',
    cooldown: 'Please wait before requesting another verification email.',
    failure: 'Could not send verification email. Try again.',
  },
  fr: {
    sent: 'E-mail de vérification demandé. Consultez votre boîte de réception et vos indésirables.',
    cooldown: 'Veuillez patienter avant de demander un nouvel e-mail de vérification.',
    failure: 'Impossible d’envoyer l’e-mail de vérification. Réessayez.',
  },
  es: {
    sent: 'Correo de verificación solicitado. Revisa tu bandeja de entrada y el correo no deseado.',
    cooldown: 'Espera antes de solicitar otro correo de verificación.',
    failure: 'No se pudo enviar el correo de verificación. Inténtalo de nuevo.',
  },
};
try {
  for (const language of ['en', 'fr', 'es'])
    for (const scenario of [
      'sent',
      'cooldown',
      'header-cooldown',
      'failed',
      'already',
      'conflict',
      'malformed',
    ]) {
      const context = await browser.newContext({
        viewport: { width: language === 'en' ? 1440 : language === 'fr' ? 390 : 320, height: 900 },
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      let requests = 0;
      await page.addInitScript((language) => {
        localStorage.setItem('devup.language', language);
        localStorage.setItem('devup.device-theme', language === 'fr' ? 'dark' : 'light');
        sessionStorage.setItem('devup.access-token', 'contract-fixture');
      }, language);
      await page.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        const json = (body, status = 200, headers = {}) =>
          route.fulfill({
            status,
            headers,
            contentType: 'application/json',
            body: JSON.stringify(body),
          });
        if (path.endsWith('/auth/profile'))
          return json({
            id: 'u1',
            username: 'Alex',
            email: 'alex@example.test',
            emailVerified: false,
            theme: 'dark',
          });
        if (path.endsWith('/email-verification/confirm')) {
          assert.deepEqual(route.request().postDataJSON(), { code: '123456' });
          return route.fulfill({ status: 204 });
        }
        if (path.endsWith('/email-verification/request')) {
          requests++;
          if (requests > 1) return json({ status: 'sent', retryAfterSeconds: 9 });
          if (scenario === 'cooldown')
            return json({ code: 'VERIFICATION_COOLDOWN', retryAfterSeconds: 31 }, 429, {
              'Retry-After': '19',
            });
          if (scenario === 'header-cooldown')
            return json({ code: 'VERIFICATION_COOLDOWN' }, 429, { 'Retry-After': '23' });
          if (scenario === 'failed') return json({ code: 'EMAIL_SEND_FAILED' }, 503);
          if (scenario === 'already') return json({ status: 'already_verified' });
          if (scenario === 'conflict')
            return json({ message: 'Could not issue a verification code' }, 409);
          if (scenario === 'malformed') return json({});
          return json({ status: 'sent', retryAfterSeconds: 17 });
        }
        return json([]);
      });
      await page.goto(base + '/verify-email');
      if (scenario !== 'already') {
        await page.locator('.verification-form .otp-box').first().waitFor();
        const geometry = await page.locator('.verification-form').evaluate((form) => {
          const bounds = form.getBoundingClientRect();
          const boxes = [...form.querySelectorAll('.otp-box')].map((box) =>
            box.getBoundingClientRect(),
          );
          return (
            bounds.width <= 420 &&
            bounds.left >= 0 &&
            bounds.right <= innerWidth &&
            boxes.every((box) => box.left >= bounds.left && box.right <= bounds.right) &&
            Math.max(...boxes.map((box) => box.width)) -
              Math.min(...boxes.map((box) => box.width)) <
              1
          );
        });
        assert.ok(geometry, 'Compact verification form and equal code boxes fit the viewport');
        if (scenario === 'sent')
          await page.screenshot({ path: '/tmp/verification-layout-' + language + '.png' });
      }
      const copy = copies[language];
      if (scenario === 'already') {
        await page.locator('.auth-success-card').waitFor();
        assert.equal(await page.locator('.otp-box').count(), 0);
      } else if (scenario === 'sent' || scenario.includes('cooldown')) {
        await page
          .getByText(scenario === 'sent' ? copy.sent : copy.cooldown, { exact: true })
          .waitFor();
        const timer = page.getByRole('timer');
        await timer.waitFor();
        const expected = scenario === 'sent' ? 17 : scenario === 'cooldown' ? 31 : 23;
        assert.ok(
          new RegExp('(?:' + expected + '|' + (expected - 1) + ')').test(await timer.innerText()),
          'Uses the server delay',
        );
        if (scenario !== 'sent')
          assert.equal(
            await page.getByText(copy.sent, { exact: true }).count(),
            0,
            'Cooldown never claims delivery',
          );
        if (scenario === 'sent') {
          await page.locator('.otp-box').first().fill('123456');
          await page.locator('.auth-submit').click();
          await page.locator('.auth-success-card').waitFor();
        }
      } else {
        await page.getByText(copy.failure, { exact: true }).waitFor();
        assert.equal(await page.getByRole('timer').count(), 0);
        assert.equal(await page.getByText(copy.sent, { exact: true }).count(), 0);
        assert.equal(await page.locator('.auth-alert--error').count(), 1);
        await page.locator('.resend-button').click();
        await page.getByText(copy.sent, { exact: true }).waitFor();
        assert.equal(await page.locator('.auth-alert--error').count(), 0);
        assert.equal(requests, 2);
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
  console.log(
    'Verification contract passed in EN/FR/ES: sent delay, body/header cooldown, already verified, 503/409/malformed recovery, and existing 204 confirmation.',
  );
} finally {
  await browser.close();
}
