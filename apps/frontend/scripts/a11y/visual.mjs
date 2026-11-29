import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
export async function verifyVisualAccess(page, name) {
  const measure = () =>
    page.evaluate(() => {
      const main = document.querySelector('main');
      const clipped = [...document.querySelectorAll('main button, main label, main h1, main h2')]
        .filter((el) => {
          if (
            !el.getClientRects().length ||
            el.clientWidth <= 0 ||
            !(el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2)
          )
            return false;
          const box = el.getBoundingClientRect();
          const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let node;
          while ((node = walk.nextNode())) {
            if (!node.textContent.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const rect of range.getClientRects())
              if (
                rect.left < box.left - 2 ||
                rect.right > box.right + 2 ||
                rect.top < box.top - 2 ||
                rect.bottom > box.bottom + 2
              )
                return true;
          }
          return false;
        })
        .map((el) => ({
          tag: el.tagName,
          text: el.textContent.trim().slice(0, 90),
          width: el.clientWidth,
          scrollWidth: el.scrollWidth,
          height: el.clientHeight,
          scrollHeight: el.scrollHeight,
        }));
      return {
        width: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        mainWidth: main?.clientWidth,
        mainScrollWidth: main?.scrollWidth,
        clipped,
        outside: [...document.body.querySelectorAll('*')]
          .filter((el) => {
            if (el.closest('.logo-carousel-track')) return false;
            let parent = el.parentElement;
            while (parent && parent !== document.body) {
              if (['hidden', 'clip', 'auto', 'scroll'].includes(getComputedStyle(parent).overflowX))
                return false;
              parent = parent.parentElement;
            }
            const r = el.getBoundingClientRect();
            return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1);
          })
          .slice(0, 45)
          .map((el) => ({
            tag: el.tagName,
            cls: el.className?.baseVal ?? el.className,
            text: el.textContent.trim().slice(0, 60),
            width: el.getBoundingClientRect().width,
            right: el.getBoundingClientRect().right,
          })),
      };
    });
  const baseline = await measure();
  assert.ok(baseline.documentWidth <= baseline.width + 1, name + ' baseline outer reflow');
  const spacing = await page.addStyleTag({
    content:
      '* {line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important;} p {margin-bottom:2em!important;}',
  });
  const textSpacing = await measure();
  assert.ok(
    textSpacing.documentWidth <= textSpacing.width + 1,
    name + ' text spacing outer reflow',
  );
  await spacing.evaluate((el) => el.remove());
  await page.evaluate(() => {
    window.__a11yFonts = [...document.body.querySelectorAll('*')].map((el) => ({
      el,
      value: el.style.getPropertyValue('font-size'),
      priority: el.style.getPropertyPriority('font-size'),
      size: parseFloat(getComputedStyle(el).fontSize),
    }));
    for (const item of window.__a11yFonts)
      item.el.style.setProperty('font-size', item.size * 2 + 'px', 'important');
  });
  const enlarged = await measure();
  if (enlarged.documentWidth > enlarged.width + 1) {
    await fs.mkdir('/tmp/devup-a11y/screenshots', { recursive: true });
    await page.screenshot({
      path: '/tmp/devup-a11y/screenshots/' + name + '-enlarged-failure.png',
    });
  }
  await page.evaluate(() => {
    for (const item of window.__a11yFonts) {
      if (item.value) item.el.style.setProperty('font-size', item.value, item.priority);
      else item.el.style.removeProperty('font-size');
    }
    delete window.__a11yFonts;
  });
  assert.ok(
    enlarged.documentWidth <= enlarged.width + 1,
    name +
      ' enlarged text outer reflow ' +
      JSON.stringify({
        width: enlarged.width,
        documentWidth: enlarged.documentWidth,
        clipped: enlarged.clipped.slice(0, 4),
        outside: enlarged.outside,
      }),
  );
  await fs.writeFile(
    '/tmp/devup-a11y/' + name + '-visual.json',
    JSON.stringify(
      {
        baseline,
        textSpacing,
        enlarged,
        note: '320 CSS-pixel reflow and synthetic 2x text stress; not a claim of real browser zoom or screen-reader testing.',
      },
      null,
      2,
    ),
  );
  return { baseline, textSpacing, enlarged };
}
