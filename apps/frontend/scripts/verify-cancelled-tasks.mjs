import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: ['--no-sandbox'],
});
const base = process.env.DEVUP_APP_URL || 'http://127.0.0.1:5182';
const wid = '11111111-1111-4111-8111-111111111111',
  uid = '22222222-2222-4222-8222-222222222222';
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 950 } }),
      page = await context.newPage();
    const errors = [],
      mutations = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(
      ({ theme }) => {
        sessionStorage.setItem('devup.access-token', 'cancel-fixture');
        localStorage.setItem('devup.device-theme', theme);
        localStorage.setItem('devup.language', 'en');
      },
      { theme },
    );
    const tasks = [
      ['pointer', 'REVIEW'],
      ['keyboard', 'TODO'],
      ['other', 'REVIEW'],
      ['blocked', 'REVIEW'],
      ['done', 'DONE'],
      ['cancelled', 'CANCELLED'],
    ].map(([id, status]) => ({
      id,
      title: 'Task ' + id,
      taskKey: 'TASK-' + id,
      status,
      description: 'Keep this description',
      acceptanceCriteria: 'Keep these criteria',
      priority: 'HIGH',
      dueAt: '2026-12-20T12:00:00Z',
      position: 0,
      isBlocked: id === 'blocked',
      blockedReason: id === 'blocked' ? 'Keep blocker details' : null,
    }));
    const statuses = ['BACKLOG', 'TODO', 'READY', 'IN_PROGRESS', 'REVIEW', 'DONE', 'CANCELLED'];
    const workspace = { id: wid, ownerId: 'owner', name: 'Cancellation test', archivedAt: null };
    await page.route('**/api/**', (route) => {
      const request = route.request(),
        path = new URL(request.url()).pathname;
      const json = (body, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (request.method() !== 'GET')
        mutations.push({ path, method: request.method(), body: request.postDataJSON() });
      if (path === '/api/auth/profile')
        return json({
          id: uid,
          username: 'Alex Morgan',
          email: 'alex@example.test',
          emailVerified: true,
          avatarUrl: '/devup.svg',
        });
      if (path === '/api/workspaces/' + wid) return json(workspace);
      if (path === '/api/workspaces') return json([workspace]);
      if (path.endsWith('/members'))
        return json([
          { userId: uid, username: 'Alex Morgan', avatarUrl: '/devup.svg', isOwner: false },
          { userId: 'other-user', username: 'Other member', avatarUrl: null },
        ]);
      if (path.endsWith('/board'))
        return json({
          columns: statuses.map((status) => ({
            status,
            tasks: tasks.filter((task) => task.status === status),
          })),
          assigneesByTaskId: Object.fromEntries(
            tasks.map((task) => [task.id, task.id === 'other' ? 'other-user' : uid]),
          ),
          activeCount: 0,
          activeWipLimit: 5,
        });
      if (path.endsWith('/transition')) {
        const task = tasks.find((task) => path === '/api/tasks/' + task.id + '/transition');
        assert.notEqual(task.id, 'other');
        assert.notEqual(task.status, 'DONE');
        assert.equal(task.isBlocked, false);
        assert.equal(request.postDataJSON().toStatus, 'CANCELLED');
        task.status = 'CANCELLED';
        return json(task);
      }
      if (path.endsWith('/projects'))
        return json([
          {
            id: 'project',
            name: 'Preserved project',
            ownerId: 'owner',
            status: 'active',
            milestones: [
              { id: 'milestone', name: 'Preserved milestone', progress: { done: 0, total: 1 } },
            ],
            tasks: tasks.map((task) => ({ ...task, milestoneId: 'milestone' })),
            progress: { done: 0, total: tasks.length },
          },
        ]);
      if (path.endsWith('/watch')) return json({ watching: false });
      if (path.endsWith('/comments'))
        return json([
          {
            id: 'comment',
            authorId: uid,
            content: 'Keep this existing comment',
            createdAt: '2026-12-01T12:00:00Z',
          },
        ]);
      if (path.endsWith('/dependencies'))
        return json([{ id: 'dependency', dependsOnTaskId: 'done' }]);
      if (path.includes('unread-count')) return json({ count: 0 });
      return json([]);
    });
    const board = () => page.locator('.wu-board-section');
    const cancelled = () => page.getByRole('region', { name: 'Cancelled', exact: true });
    await page.goto(base + '/workspaces/' + wid + '?page=board');
    await page.locator('.wu-board-grip[aria-label="Move Task pointer"]').waitFor();
    assert.equal(
      await page.getByRole('button', { name: 'Move Task other', exact: true }).count(),
      0,
      'Other assignee cannot be dragged',
    );
    assert.equal(
      await cancelled().getByRole('button', { name: 'Move Task cancelled', exact: true }).count(),
      0,
      'Cancelled cards cannot be dragged',
    );
    // Pointer cancellation into the regular final column.
    await board().evaluate((el) => (el.scrollLeft = el.scrollWidth));
    const handle = page.getByRole('button', { name: 'Move Task pointer', exact: true });
    const source = await handle.boundingBox(),
      target = await cancelled().boundingBox();
    await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
    await page.mouse.down();
    await page.mouse.move(source.x + source.width / 2 + 10, source.y + source.height / 2, {
      steps: 3,
    });
    await page.mouse.move(target.x + target.width / 2, target.y + 160, { steps: 20 });
    await page.mouse.up();
    await cancelled().getByText('Task pointer', { exact: true }).waitFor();
    // Keyboard cancellation skips columns that are not valid transitions.
    await board().evaluate((el) => (el.scrollLeft = 0));
    const keyboard = page.getByRole('button', { name: 'Move Task keyboard', exact: true });
    await keyboard.focus();
    await page.keyboard.press('Space');
    await page.waitForTimeout(100);
    for (
      let step = 0;
      step < 8 && (await cancelled().getAttribute('data-drop-target')) !== 'true';
      step++
    ) {
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(160);
    }
    assert.equal(
      await cancelled().getAttribute('data-drop-target'),
      'true',
      'Keyboard can reach the valid Cancelled target',
    );
    await page.keyboard.press('Space');
    await cancelled().getByText('Task keyboard', { exact: true }).waitFor();
    assert.equal(
      mutations.filter((item) => item.method === 'PATCH').length,
      0,
      'Cancellation never sends a forbidden position PATCH',
    );
    // Existing information remains visible after cancellation and a fresh board fetch.
    await page.reload();
    await board().evaluate((el) => (el.scrollLeft = el.scrollWidth));
    await cancelled().getByText('Task pointer', { exact: true }).click();
    const drawer = page.locator('.wu-task-drawer');
    await drawer.getByText('Keep this existing comment', { exact: true }).waitFor();
    for (const value of [
      'Keep this description',
      'Keep these criteria',
      'Preserved project',
      'Preserved milestone',
      'Task done',
    ])
      await drawer.getByText(value, { exact: true }).first().waitFor();
    assert.match(await drawer.locator('.wu-task-summary').first().innerText(), /Alex Morgan/);
    assert.equal(await drawer.locator('.wu-priority').innerText(), 'High');
    assert.equal(await drawer.locator('.wu-task-summary .wu-avatar-image').count(), 1);
    assert.equal(await drawer.getByRole('button', { name: 'Edit task', exact: true }).count(), 0);
    assert.equal(
      await drawer.getByRole('button', { name: 'Post comment', exact: true }).count(),
      0,
    );
    assert.equal(
      await drawer.getByRole('button', { name: 'Edit comment', exact: true }).count(),
      0,
    );
    assert.equal(
      await drawer.getByRole('button', { name: 'Delete comment', exact: true }).count(),
      0,
    );
    assert.equal(
      await drawer.locator('input,textarea,[role="combobox"]').count(),
      0,
      'Cancelled details are read-only',
    );
    await drawer.evaluate(el => Promise.all(el.getAnimations({subtree:true}).map(animation => animation.finished.catch(() => {}))));
    await page.screenshot({ path: '/tmp/cancelled-task-' + theme + '.png' });
    assert.deepEqual(errors, []);
    assert.equal(mutations.length, 2, 'Only the two permitted cancellation requests were sent');
    await context.close();
  }
  console.log(
    'Cancelled tasks passed: pointer + keyboard cancellation, no forbidden position PATCH, assigned-user permissions, immutable cancelled cards, preserved details/project/dependencies/comments after reload, and no editing/comment controls in both themes.',
  );
} finally {
  await browser.close();
}
