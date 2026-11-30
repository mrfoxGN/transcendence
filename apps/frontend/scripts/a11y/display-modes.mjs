import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

// Computed colors are sampled in the browser, including color-mix() hover colors.
export async function verifyDisplayModes(page, name) {
  const report = { name, controls: [] };
  const primary = page
    .locator('.wu-button--primary:not(:disabled)')
    .filter({ visible: true })
    .first();
  if (await primary.count()) {
    for (const state of ['rest', 'hover', 'focus']) {
      if (state === 'hover') await primary.hover();
      if (state === 'focus') {
        await page.mouse.move(0, 0);
        await page.keyboard.press('Tab');
        await primary.focus();
      }
      await page.waitForTimeout(180);
      const sample = await primary.evaluate((el) => {
        const css = getComputedStyle(el);
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        function rgba(color) {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
        }
        function luminance(rgb) {
          return rgb
            .map((n) => n / 255)
            .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4))
            .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0);
        }
        function contrast(a, b) {
          const x = luminance(a),
            y = luminance(b);
          return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
        }
        const stops = css.backgroundImage.match(
          /rgba?\([^)]*\)|color\(srgb[^)]*\)|#[a-f0-9]{3,8}/gi,
        ) || [css.backgroundColor];
        const colors = stops.map(rgba),
          fg = rgba(css.color);
        const ratios = colors.map((bg) => contrast(fg, bg));
        // Include interpolated colors rather than assuming only endpoints matter.
        for (let i = 1; i < colors.length; i++)
          for (let t = 0; t <= 1; t += 0.05)
            ratios.push(
              contrast(
                fg,
                colors[i - 1].map((v, j) => v * (1 - t) + colors[i][j] * t),
              ),
            );
        return {
          foreground: css.color,
          background: css.backgroundImage,
          minContrast: Math.min(...ratios),
          outlineStyle: css.outlineStyle,
          outlineWidth: css.outlineWidth,
        };
      });
      report.controls.push({ state, ...sample });
      assert.ok(
        sample.minContrast >= 4.5,
        name + ' primary ' + state + ' contrast ' + sample.minContrast,
      );
      if (state === 'focus')
        assert.ok(
          sample.outlineStyle !== 'none' && parseFloat(sample.outlineWidth) >= 2,
          name + ' keyboard focus',
        );
    }
  }
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await page.keyboard.press('Tab');
  const focused = await page.evaluate(() => {
    const el = document.activeElement,
      css = getComputedStyle(el);
    return {
      tag: el.tagName,
      outline: css.outlineStyle,
      width: css.outlineWidth,
      forced: matchMedia('(forced-colors:active)').matches,
      reduced: matchMedia('(prefers-reduced-motion:reduce)').matches,
    };
  });
  assert.ok(focused.forced && focused.reduced);
  assert.ok(
    focused.outline !== 'none' && parseFloat(focused.width) >= 2,
    name + ' forced-color focus',
  );
  report.forcedColors = focused;
  await fs.mkdir('/tmp/devup-a11y/screenshots', { recursive: true });
  await page.screenshot({ path: '/tmp/devup-a11y/screenshots/' + name + '-forced.png' });
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' });
  await page.screenshot({ path: '/tmp/devup-a11y/screenshots/' + name + '.png' });
  await fs.writeFile('/tmp/devup-a11y/' + name + '-display.json', JSON.stringify(report, null, 2));
  console.log(name + ' contrast/focus/forced-colors checks passed');
}

export async function verifyLandingPause(page) {
  await page.getByRole('button', { name: 'Pause animations', exact: true }).click();
  assert.equal(await page.locator('.landing').getAttribute('data-motion'), 'paused');
  assert.equal(await page.evaluate(() => localStorage.getItem('devup.motion-paused')), 'true');
  const animationStates = await page.evaluate(() =>
    [...document.querySelectorAll('.landing *')]
      .filter((el) => getComputedStyle(el).animationName !== 'none')
      .map((el) => getComputedStyle(el).animationPlayState),
  );
  assert.ok(
    animationStates.every((state) => state.split(',').every((value) => value.trim() === 'paused')),
    'CSS animations pause',
  );
  await page.reload();
  await page.getByRole('button', { name: 'Resume animations', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Resume animations', exact: true }).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByText('Animations paused by your device settings', { exact: true }).waitFor();
  assert.equal(await page.locator('.landing').getAttribute('data-motion'), 'paused');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  console.log('Landing pause, persistence, and device reduced-motion passed');
}
