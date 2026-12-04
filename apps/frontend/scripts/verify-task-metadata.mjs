import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: ['--no-sandbox'],
});
const base = process.env.DEVUP_APP_URL || 'http://127.0.0.1:5182';
const wid = '11111111-1111-4111-8111-111111111111';
const uid = '22222222-2222-4222-8222-222222222222';
const priorities = ['LOW', 'MEDIUM', 'HIGH', 'URGENT', null];
const assignments = [uid, 'missing-photo', 'broken-photo', uid, undefined];
const workspace = { id: wid, ownerId: uid, name: 'Task metadata test', archivedAt: null };
const tasks = ['BACKLOG', 'TODO'].flatMap((status) =>
  priorities.map((priority, index) => ({
    id: status + index,
    taskKey: 'TASK-' + (index + 1),
    title: status + ' ' + (priority || 'NONE'),
    status,
    priority,
    position: index,
    description: '',
    dueAt: null,
    isBlocked: false,
  })),
);
try {
  for (const theme of ['light', 'dark'])
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 950 } });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(
        ({ theme }) => {
          sessionStorage.setItem('devup.access-token', 'metadata-fixture');
          localStorage.setItem('devup.device-theme', theme);
          localStorage.setItem('devup.language', 'en');
        },
        { theme },
      );
      await page.route('**/avatar-portrait.svg', (route) =>
        route.fulfill({
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="200"><rect width="80" height="200" fill="#7052bd"/></svg>',
        }),
      );
      await page.route('**/avatar-broken.png', (route) => route.fulfill({ status: 404, body: '' }));
      let watching = false;
      await page.route('**/api/**', (route) => {
        const path = new URL(route.request().url()).pathname;
        const json = (body) =>
          route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        if (path === '/api/auth/profile')
          return json({
            id: uid,
            username: 'Alex Morgan',
            email: 'alex@example.test',
            emailVerified: true,
            avatarUrl: null,
          });
        if (path === '/api/workspaces/' + wid) return json(workspace);
        if (path === '/api/workspaces') return json([workspace]);
        if (path.endsWith('/watch')) {
          if (route.request().method() === 'PUT') watching = true;
          if (route.request().method() === 'DELETE') watching = false;
          return json({ watching });
        }
        if (path.endsWith('/members'))
          return json([
            {
              userId: uid,
              username: 'Alex Morgan',
              avatarUrl: '/avatar-portrait.svg',
              isOwner: true,
            },
            { userId: 'missing-photo', username: 'No Photo', avatarUrl: null },
            { userId: 'broken-photo', username: 'Broken Photo', avatarUrl: '/avatar-broken.png' },
          ]);
        if (path.endsWith('/board'))
          return json({
            columns: ['BACKLOG', 'TODO'].map((status) => ({
              status,
              tasks: tasks.filter((task) => task.status === status),
            })),
            assigneesByTaskId: Object.fromEntries(
              tasks
                .filter((task) => assignments[task.position])
                .map((task) => [task.id, assignments[task.position]]),
            ),
            activeCount: 0,
            activeWipLimit: 5,
          });
        if (path.includes('unread-count')) return json({ count: 0 });
        return json([]);
      });
      const tableColors = {};
      for (const view of ['backlog', 'board']) {
        await page.goto(base + '/workspaces/' + wid + '?page=' + view);
        await page.locator('.workspace-app[data-theme="' + theme + '"]').waitFor();
        const row = (priority) =>
          view === 'backlog'
            ? page.locator('.wu-task-list-row').filter({
                has: page.getByRole('button', { name: 'BACKLOG ' + priority, exact: true }),
              })
            : page
                .locator('.wu-task-card')
                .filter({ has: page.getByText('TODO ' + priority, { exact: true }) });
        await row('LOW').waitFor();
        await page.waitForFunction(() =>
          [...document.querySelectorAll('.wu-avatar-image')].some(
            (img) => img.complete && img.naturalWidth > 0,
          ),
        );
        assert.equal(
          await row('LOW').locator('.wu-avatar-image').getAttribute('src'),
          '/avatar-portrait.svg',
        );
        const photoBounds = await row('LOW')
          .locator('.wu-avatar-image')
          .evaluate((img) => {
            const image = img.getBoundingClientRect();
            const avatar = img.parentElement.getBoundingClientRect();
            return (
              Math.abs(image.width - image.height) < 1 &&
              Math.abs(image.height - avatar.height) < 1 &&
              getComputedStyle(img).objectFit === 'cover'
            );
          });
        assert.ok(
          photoBounds,
          'Portrait source is cropped into a square avatar without stretching',
        );
        await row('HIGH').locator('.wu-avatar').getByText('BR', { exact: true }).waitFor();
        assert.equal(
          await row('HIGH').locator('.wu-avatar-image').count(),
          0,
          'Broken image falls back to initials',
        );
        assert.match(await row('MEDIUM').locator('.wu-avatar').innerText(), /NO/);
        assert.equal(
          await row('NONE').locator('.wu-avatar').count(),
          0,
          'Unassigned task has no invented avatar',
        );
        for (const priority of ['LOW', 'MEDIUM', 'HIGH', 'URGENT']) {
          const badge = row(priority).locator('.wu-priority');
          assert.equal((await badge.innerText()).toUpperCase(), priority);
          const colors = await badge.evaluate((el) => ({
            text: getComputedStyle(el).color,
            dot: getComputedStyle(el.querySelector('i')).backgroundColor,
          }));
          assert.equal(colors.text, colors.dot, 'Dot matches priority text in both themes');
          if (view === 'backlog') tableColors[priority] = colors.text;
          else
            assert.equal(
              colors.text,
              tableColors[priority],
              'Table and board use the same priority color',
            );
        }
        assert.equal(
          new Set(Object.values(tableColors)).size,
          4,
          'Every assigned priority has a distinct color',
        );
        if (view === 'backlog')
          assert.equal(
            await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
            false,
          );
        await page.screenshot({ path: `/tmp/task-metadata-${view}-${theme}-${width}.png` });
      }
      await page.locator('.wu-task-card').getByText('TODO LOW', { exact: true }).click();
      const drawer = page.locator('.wu-task-drawer');
      await drawer.waitFor();
      const edit = drawer
        .locator('.wu-drawer-head')
        .getByRole('button', { name: 'Edit task', exact: true });
      assert.equal(await drawer.getByRole('button', { name: 'Edit task', exact: true }).count(), 1);
      assert.equal(
        await drawer.locator('.wu-task-summary .wu-avatar-image').getAttribute('src'),
        '/avatar-portrait.svg',
      );
      assert.equal(await drawer.locator('.wu-task-summary .wu-priority').innerText(), 'Low');
      await drawer.getByRole('button', { name: 'Watch task', exact: true }).click();
      await drawer.getByRole('button', { name: 'Watching', exact: true, pressed: true }).waitFor();
      await drawer.getByRole('button', { name: 'Watching', exact: true }).click();
      await drawer
        .getByRole('button', { name: 'Watch task', exact: true, pressed: false })
        .waitFor();
      await page.evaluate(() =>
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: {
            writeText: async (value) => {
              window.__copiedTaskLink = value;
            },
          },
        }),
      );
      await drawer.getByRole('button', { name: 'Copy link', exact: true }).click();
      assert.equal(
        new URL(await page.evaluate(() => window.__copiedTaskLink)).searchParams.get('task'),
        'TASK-1',
      );
      assert.equal(
        await drawer.locator('.wu-task-action > svg:visible').count(),
        3,
        'All action icons remain visible',
      );
      const buttonsFit = await drawer.locator('.wu-task-action').evaluateAll((buttons) =>
        buttons.every((button) => {
          const rect = button.getBoundingClientRect();
          return (
            rect.left >= 0 && rect.right <= innerWidth && (innerWidth > 600 || rect.height >= 44)
          );
        }),
      );
      assert.ok(buttonsFit, 'Toolbar actions fit the viewport with mobile touch targets');
      await page.screenshot({ path: `/tmp/task-drawer-${theme}-${width}.png` });
      await edit.click();
      await drawer.locator('input[name="title"]').waitFor();
      await drawer.getByRole('button', { name: 'Done editing', exact: true }).click();
      await edit.waitFor();
      await drawer.getByRole('button', { name: 'Close details', exact: true }).click();
      await drawer.waitFor({ state: 'detached' });
      assert.deepEqual(errors, []);
      await context.close();
    }
  console.log(
    'Task metadata passed: table/board, light/dark, desktop/mobile, member photos, missing/broken photo fallbacks, unassigned tasks, and four matching distinct priority colors.',
  );
} finally {
  await browser.close();
}
