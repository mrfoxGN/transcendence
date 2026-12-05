import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: ['--no-sandbox'],
});
const base = process.env.DEVUP_APP_URL || 'http://127.0.0.1:5182';
const wid = '11111111-1111-4111-8111-111111111111';
const destination = '/workspaces/' + wid + '?page=files#file-old';
try {
  for (const scenario of [
    { name: 'no-membership', status: 403 },
    { name: 'removed-workspace', status: 404 },
    { name: 'server-unavailable', status: 500 },
    { name: 'two-factor', status: 403, twoFactor: true },
    { name: 'permitted-return', status: 200 },
    ...[1440, 390].flatMap((width) =>
      [false, true].map((twoFactor) => ({
        name: 'explicit-logout-' + width + '-' + twoFactor,
        status: 200,
        explicitLogout: true,
        width,
        twoFactor,
      })),
    ),
    { name: 'new-registration', status: 403, register: true },
    { name: 'direct-forbidden', status: 403, direct: true },
    { name: 'direct-missing', status: 404, direct: true },
  ]) {
    const context = await browser.newContext({
      viewport: { width: scenario.width || 1440, height: 900 },
    });
    const page = await context.newPage();
    const navigations = [],
      workspaceTokens = [],
      errors = [];
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) navigations.push(new URL(frame.url()).pathname);
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/api/**', (route) => {
      const request = route.request(),
        path = new URL(request.url()).pathname;
      const json = (body, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (path === '/api/auth/register') return json({ id: 'new-user' });
      if (path === '/api/auth/login')
        return json(
          scenario.twoFactor
            ? { twoFactorRequired: true, twoFactorToken: 'challenge' }
            : { accessToken: 'new-account' },
        );
      if (path === '/api/auth/login/2fa') return json({ accessToken: 'new-account' });
      if (path === '/api/auth/profile')
        return json({
          id: 'new-user',
          username: 'New member',
          email: 'new@example.test',
          emailVerified: true,
          avatarUrl: null,
        });
      const workspace = {
        id: wid,
        ownerId: 'new-user',
        name: 'Authorized workspace',
        description: null,
        archivedAt: null,
      };
      if (path === '/api/workspaces/' + wid) {
        workspaceTokens.push(request.headers().authorization);
        return scenario.status === 200
          ? json(workspace)
          : json({ message: scenario.status === 403 ? 'Forbidden' : 'Not found' }, scenario.status);
      }
      if (path === '/api/workspaces') return json(scenario.status === 200 ? [workspace] : []);
      if (path.endsWith('/board'))
        return json({
          columns: [],
          boardColumns: [],
          activeCount: 0,
          activeWipLimit: 5,
          assigneesByTaskId: {},
        });
      if (path.includes('unread-count')) return json({ count: 0 });
      return json([]);
    });
    if (scenario.explicitLogout) {
      // Leave an older login return URL in history, then explicitly log out from the selector.
      await page.goto(base + '/login?' + new URLSearchParams({ next: destination }));
      await page.evaluate(() => sessionStorage.setItem('devup.access-token', 'new-account'));
      await page.goto(base + '/workspaces');
      await page.getByRole('button', { name: 'Log out', exact: true }).click();
      await page.waitForURL((url) => url.pathname === '/login');
      await page.goBack();
      assert.equal(await page.evaluate(() => sessionStorage.getItem('devup.explicit-logout')), '1');
      assert.equal(await page.locator('.workspace-app').count(), 0);
    }
    if (scenario.direct) {
      await page.goto(base + '/');
      await page.evaluate(() => sessionStorage.setItem('devup.access-token', 'new-account'));
      await page.goto(base + destination);
    } else {
      await page.goto(
        base +
          (scenario.register ? '/register' : '/login') +
          '?' +
          new URLSearchParams({ next: destination }),
      );
      if (scenario.register) await page.locator('#auth-username').fill('New member');
      await page.locator('#auth-email').fill('new@example.test');
      await page.locator('#auth-password').fill('Password123!');
      await page.locator('form.auth-form button[type=submit]').click();
      if (scenario.twoFactor) {
        await page.locator('.otp-box').first().waitFor();
        for (let i = 0; i < 6; i++) await page.locator('.otp-box').nth(i).fill('123456'[i]);
        // Completing the sixth digit submits the existing two-factor flow automatically.
      }
    }
    if (scenario.register) {
      await page.waitForURL(
        (url) => url.pathname === '/onboarding' && url.searchParams.get('next') === '/workspaces',
      );
    } else if (scenario.explicitLogout) {
      await page.waitForURL((url) => url.pathname === '/workspaces');
      await page.getByRole('heading', { name: 'Choose a workspace', exact: true }).waitFor();
      assert.equal(
        await page.evaluate(() => sessionStorage.getItem('devup.explicit-logout')),
        null,
      );
      assert.equal(workspaceTokens.length, 0, 'Logout ignores historical workspace return URLs');
    } else if (scenario.status === 200) {
      await page.waitForURL(base + destination);
      await page.locator('.workspace-app').waitFor();
    } else {
      await page.waitForURL((url) => url.pathname === '/workspaces');
      await page
        .getByText('Create a workspace for your team or join one by accepting an invitation.', {
          exact: true,
        })
        .waitFor();
      assert.equal(
        await page.locator('.workspace-app').count(),
        0,
        'No stale workspace shell for an account without workspaces',
      );
      assert.equal(await page.getByText('Forbidden', { exact: true }).count(), 0);
      if (!scenario.direct)
        assert(
          !navigations.includes('/workspaces/' + wid),
          'Login must not navigate to an unauthorized return URL',
        );
    }
    if (!scenario.explicitLogout) assert(workspaceTokens.length > 0);
    assert(
      workspaceTokens.every((token) => token === 'Bearer new-account'),
      'Access is checked with the new account token',
    );
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log(
    'Workspace access routing passed: fresh account without workspaces, 403/404/500 returns, 2FA, registration, permitted return preservation, explicit logout plus Back on desktop/mobile with and without 2FA, direct inaccessible URLs, new-token authorization, and no stale shell/retry screen.',
  );
} finally {
  await browser.close();
}
