import { pickOption } from './select-control.mjs';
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
export async function verifyMuiLayouts({ page, root, projects }) {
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
  if (phase === 'after' && process.env.MUI_COMPARE_BASELINE === '1') {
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
  if (phase === 'after' && process.env.MUI_SMOKE === '1') {
    await page.setViewportSize({ width: 1440, height: 950 });
    await page.evaluate(() => localStorage.setItem('devup.device-theme', 'light'));
    await page.goto(root + 'home');
    await page.getByRole('button', { name: 'New task', exact: true }).click();
    const taskDialog = page.getByRole('dialog', { name: 'Create a task', exact: true });
    await taskDialog.waitFor();
    await taskDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await taskDialog.waitFor({ state: 'detached' });

    await page.goto(root + 'settings');
    await page
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('button', { name: 'Appearance', exact: true })
      .click();
    await page.getByRole('region', { name: 'Appearance settings', exact: true }).waitFor();
    await page.setViewportSize({ width: 390, height: 950 });
    await page.locator('.wu-settings-mobile-trigger').click();
    await page
      .getByRole('dialog', { name: 'Settings sections', exact: true })
      .getByRole('button', { name: 'Profile', exact: true })
      .click();
    await page.getByRole('region', { name: 'Profile settings', exact: true }).waitFor();
    assert.equal(
      await page.getByRole('dialog').count(),
      0,
      'Settings drawer closes after navigation',
    );

    await page.setViewportSize({ width: 1440, height: 950 });
    await page.goto(root + 'analytics');
    await page.getByRole('button', { name: 'Data table', exact: true }).click();
    await page.locator('.wu-analytics-workbench table').first().waitFor();
    await pickOption(
      page,
      page.getByRole('combobox', { name: 'Analytics period', exact: true }),
      'Last 7 days',
    );
    await page.getByRole('button', { name: 'Charts', exact: true }).click();

    await page.goto(root + 'files');
    await page.getByRole('button', { name: 'Grid view', exact: true }).click();
    await page.locator('.wu-files-grid').waitFor();
    await page.getByRole('button', { name: 'List view', exact: true }).click();
    await page.locator('.wu-files-table').waitFor();

    await page.goto(root + 'notes');
    const search = page.getByRole('searchbox', { name: 'Search notes', exact: true });
    await search.fill('qa-no-matching-note');
    assert.equal(await page.locator('.wu-note-gradient-card').count(), 0);
    await search.fill('');
    await page.locator('.wu-note-gradient-card').first().waitFor();
    await pickOption(page, page.getByRole('combobox', { name: 'Sort notes', exact: true }), 'name');
    assert.equal(await page.locator('.wu-select-popup:popover-open').count(), 0);

    const originalCount = projects.length;
    try {
      for (let i = 0; i < 9; i++)
        projects.push({ ...projects[0], id: 'mui-project-' + i, name: 'Responsive project ' + i });
      for (const [width, columns] of [
        [320, 1],
        [390, 1],
        [768, 2],
        [1440, 4],
      ]) {
        await page.setViewportSize({ width, height: 950 });
        await page.goto(root + 'projects');
        await page.waitForFunction(
          (count) => document.querySelectorAll('.wu-project-folder').length === count,
          projects.length,
        );
        const actualColumns = await page.locator('.wu-project-grid > li').evaluateAll((items) => {
          const firstTop = items[0].getBoundingClientRect().top;
          return items.filter((item) => Math.abs(item.getBoundingClientRect().top - firstTop) < 1)
            .length;
        });
        assert.equal(
          actualColumns,
          columns,
          'MUI Grid controls responsive project columns at ' + width,
        );
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
          false,
        );
      }
      await page.locator('.wu-project-folder').first().click();
      await page.locator('.wu-project-overview').waitFor();
      await page.getByRole('button', { name: 'All projects', exact: true }).click();
      await page.locator('.wu-project-grid').waitFor();
    } finally {
      projects.splice(originalCount);
    }
    console.log(
      'MUI interactions passed: dashboard dialog, desktop/mobile Settings navigation, Analytics filters, Files views, Notes search/sort, and 1/2/4-column project grid.',
    );
  }
  await fs.writeFile('/tmp/mui-layout-' + phase + '.json', JSON.stringify(report, null, 2));
  console.log(
    `MUI ${phase}: ${report.length} light/dark viewport checks; layout presence, overflow, card styles, and optional before/after comparison checked.`,
  );
}
