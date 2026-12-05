import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const selectors = {
  home: '.wu-home-grid',
  settings: '.wu-settings-layout',
  analytics: '.wu-analytics-controls',
  projects: '.wu-project-grid',
  files: '.wu-files-toolbar',
  notes: '.wu-notes-card-tools',
  chat: '.wu-chat-layout',
  board: '.wu-board-section',
};
export async function verifyMuiLayouts({ page, root }) {
  const phase = process.env.MUI_LAYOUT_PHASE || 'after';
  const migrated = (process.env.MUI_PAGES || 'home,settings,analytics,projects,files,notes').split(
    ',',
  );
  const report = [];
  await page.goto(root + 'home');
  for (const theme of ['light', 'dark'])
    for (const width of [320, 390, 768, 1440]) {
      await page.evaluate((theme) => {
        localStorage.setItem('devup.device-theme', theme);
        localStorage.setItem('devup.language', 'en');
      }, theme);
      await page.setViewportSize({ width, height: 950 });
      for (const view of (process.env.MUI_VIEWS || Object.keys(selectors).join(',')).split(',')) {
        await page.goto(root + view);
        await page.locator('.workspace-app[data-theme="' + theme + '"]').waitFor();
        await page.locator(selectors[view]).first().waitFor();
        await page.waitForTimeout(300);
        const sample = await page.evaluate(
          ({ view, selector }) => {
            const root = document.querySelector('.workspace-app'),
              style = getComputedStyle(root);
            const layout = document.querySelector(selector) || document.querySelector('.wu-chat');
            const rect = layout.getBoundingClientRect();
            const cards = [
              ...document.querySelectorAll(
                '.wu-panel,.wu-project-folder,.wu-note-gradient-card,.wu-task-card',
              ),
            ]
              .slice(0, 4)
              .map((el) => {
                const s = getComputedStyle(el);
                return {
                  color: s.color,
                  background: s.backgroundColor,
                  font: s.fontFamily,
                  border: s.borderTopColor,
                  radius: s.borderTopLeftRadius,
                };
              });
            return {
              overflow: document.documentElement.scrollWidth > innerWidth + 1,
              font: style.fontFamily,
              color: style.color,
              background: style.backgroundColor,
              blue: style.getPropertyValue('--wu-blue').trim(),
              cards,
              layout: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
              mui: !!document.querySelector(
                '[data-mui-layout="' +
                  view +
                  '"] .MuiStack-root,[data-mui-layout="' +
                  view +
                  '"].MuiStack-root,[data-mui-layout="' +
                  view +
                  '"].MuiGrid-root',
              ),
              baseline: !!document.querySelector('style[data-emotion*="global"]'),
            };
          },
          { view, selector: selectors[view] },
        );
        assert.equal(sample.overflow, false, `${view} ${width} ${theme}: no document overflow`);
        assert.equal(sample.baseline, false, 'No global Emotion/CssBaseline styles');
        if (phase === 'after' && migrated.includes(view))
          assert.equal(sample.mui, true, view + ' uses a real MUI layout');
        report.push({ view, width, theme, ...sample });
        if ([390, 1440].includes(width))
          await page.screenshot({
            path: `/tmp/mui-${phase}-${view}-${theme}-${width}.png`,
            animations: 'disabled',
          });
      }
    }
  if (phase === 'after') {
    const before = JSON.parse(await fs.readFile('/tmp/mui-layout-before.json', 'utf8'));
    for (const actual of report) {
      const previous = before.find(
        (row) =>
          row.view === actual.view && row.width === actual.width && row.theme === actual.theme,
      );
      for (const key of ['font', 'color', 'background', 'blue', 'cards'])
        assert.deepEqual(actual[key], previous[key], `${actual.view}: existing ${key} preserved`);
      if (['chat', 'board'].includes(actual.view))
        assert.deepEqual(actual.layout, previous.layout, `${actual.view}: layout unchanged`);
    }
  }
  await fs.writeFile('/tmp/mui-layout-' + phase + '.json', JSON.stringify(report, null, 2));
  console.log(
    `MUI ${phase}: ${report.length} light/dark viewport checks; existing card styles, colors, fonts, and Chat/Board geometry verified.`,
  );
}
