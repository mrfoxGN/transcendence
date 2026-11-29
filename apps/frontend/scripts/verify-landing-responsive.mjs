import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chromium } from '@playwright/test';
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: ['--no-sandbox'],
});
const folder = '/tmp/devup-responsive/landing';
await fs.mkdir(folder, { recursive: true });
const records = [];
try {
  for (const language of ['en', 'fr', 'es'])
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [768, 1024],
      [1024, 768],
      [1440, 900],
    ]) {
      const context = await browser.newContext({ viewport: { width, height } });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const resources = [];
      page.on('request', (request) => resources.push(request.url()));
      await page.addInitScript(
        (language) => localStorage.setItem('devup.language', language),
        language,
      );
      await page.route('**/api/**', (route) =>
        route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }),
      );
      await page.goto((process.env.DEVUP_APP_URL || 'http://localhost:5182') + '/');
      await page.locator('.landing-hero').waitFor();
      await page.waitForTimeout(150);
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        language + ' ' + width + ' reflow',
      );
      const heading = await page.locator('h1 [aria-hidden=true]').innerText();
      assert.ok(
        await page.locator('#features').evaluate((el) => {
          const layer = getComputedStyle(el, '::before');
          return layer.content === 'none' || layer.display === 'none';
        }),
        'Obsolete dark motion layer is removed from the light preview',
      );
      assert.match(heading, /\s/, 'Animated words retain visible spacing');
      assert.equal(await page.locator('.landing-motion-control').count(), 0);
      assert.equal(
        await page.locator('.landing-reviews,.logo-carousel,.github-diff').count(),
        0,
        'Unsupported marketing previews removed',
      );
      assert.equal(await page.locator('.github-stepper button').count(), 3);
      assert.equal(
        resources.some((url) =>
          /workflow-(phone|tablet|wide)\.png|board-avatars\.png|NoteRichEditor-|WorkspaceApp-/.test(
            url,
          ),
        ),
        false,
        'Landing does not fetch large artwork or workspace/editor route code',
      );
      if (width <= 900) {
        const menu = page.locator('.landing-navigation summary');
        await menu.click();
        await page.locator('.landing-navigation nav').waitFor({ state: 'visible' });
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('.landing-navigation').getAttribute('open'), null);
      }
      await page.locator('.landing-board-demo button').click();
      assert.equal(
        await page.locator('.landing-demo-columns section[data-active=true]').count(),
        1,
      );
      await page.locator('.landing-scene-tabs button').nth(1).click();
      await page.locator('#landing-scene-preview .scene-message').first().waitFor();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForFunction(
        () => document.querySelector('.landing')?.dataset.motion === 'paused',
      );
      assert.equal(
        await page.evaluate(() =>
          document
            .getAnimations()
            .some((animation) => animation.effect?.getTiming().iterations === Infinity),
        ),
        false,
        'No unbounded automatic animation',
      );
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const metrics = await page.evaluate(() => ({
        height: document.documentElement.scrollHeight,
        javascript: performance
          .getEntriesByType('resource')
          .filter((r) => /\.js($|\?)/.test(r.name))
          .reduce((n, r) => n + r.decodedBodySize, 0),
      }));
      assert.ok(
        metrics.javascript < 650000,
        'Landing JavaScript budget (workspace/editor deferred)',
      );
      assert.ok(metrics.height < 6000, 'Landing remains compact at supported sizes');
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({ path: folder + '/' + language + '-' + width + '.png' });
      assert.deepEqual(errors, []);
      records.push({ language, width, ...metrics });
      await context.close();
    }
  // A delayed route must use the account's confirmed theme before its code arrives.
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ colorScheme: theme === 'light' ? 'dark' : 'light' });
    const page = await context.newPage();
    await page.addInitScript((theme) => {
      const token = 'e30.' + btoa(JSON.stringify({ sub: 'responsive-theme-test' })) + '.fixture';
      sessionStorage.setItem('devup.access-token', token);
      sessionStorage.setItem('devup.account-theme:responsive-theme-test', theme);
    }, theme);
    await page.route('**/api/**', (route) =>
      route.fulfill({ status: 401, contentType: 'application/json', body: '{}' }),
    );
    await page.route('**/assets/AuthPreview-*.js', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      await route.continue();
    });
    await page.goto((process.env.DEVUP_APP_URL || 'http://localhost:5182') + '/login', {
      waitUntil: 'domcontentloaded',
    });
    const loading = page.locator('.wu-route-loading');
    await loading.waitFor();
    assert.equal(
      await loading.getAttribute('data-theme'),
      theme,
      'Loading uses confirmed account preference',
    );
    await page.locator('.auth-shell').waitFor();
    await context.close();
  }
  const failureContext = await browser.newContext();
  const failurePage = await failureContext.newPage();
  await failurePage.route('**/assets/AuthPreview-*.js', (route) => route.abort());
  await failurePage.goto((process.env.DEVUP_APP_URL || 'http://localhost:5182') + '/login');
  await failurePage.getByRole('alert').filter({ hasText: 'Could not load this page.' }).waitFor();
  assert.ok(
    await failurePage.getByRole('button', { name: 'Try again', exact: true }).isVisible(),
    'Failed route has a recovery action',
  );
  await failureContext.close();
  await fs.writeFile(
    folder + '/summary.json',
    JSON.stringify(
      {
        records,
        checks:
          '15 responsive/language views, navigation, heading spacing, manual previews, motion, and landing asset budgets',
      },
      null,
      2,
    ),
  );
  console.log('Landing responsive, language, motion, and asset-budget checks passed: 15 views');
} finally {
  await browser.close();
}
