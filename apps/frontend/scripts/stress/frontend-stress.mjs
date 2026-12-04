import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

/** Read-only browser stress scenarios. All API responses and live events are synthetic. */
export async function runFrontendStress({
  page,
  browser,
  context,
  root,
  state,
  fixtures,
  errors,
  unknown,
}) {
  const out = process.env.STRESS_REPORT || '/tmp/devup-frontend-stress.json';
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  page.setDefaultTimeout(45_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    window.__stress = { longTasks: [], cls: 0, lcpMs: null };
    for (const type of ['longtask', 'layout-shift', 'largest-contentful-paint']) {
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (type === 'longtask') window.__stress.longTasks.push(entry.duration);
            if (type === 'layout-shift' && !entry.hadRecentInput)
              window.__stress.cls += entry.value;
            if (type === 'largest-contentful-paint') window.__stress.lcpMs = entry.startTime;
          }
        }).observe({ type, buffered: true });
      } catch {
        /* Metrics unavailable in a different browser are omitted. */
      }
    }
  });
  const report = {
    generatedAt: new Date().toISOString(),
    revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    environment: {
      browser: browser.version(),
      node: process.version,
      platform: os.platform(),
      cpu: os.cpus()[0]?.model,
      logicalCpus: os.cpus().length,
      memoryGiB: +(os.totalmem() / 2 ** 30).toFixed(1),
    },
    limits: [
      'Single synthetic browser, not multi-user backend capacity.',
      'Local production preview, mocked APIs, reduced motion, warm operating-system caches.',
      'Durations are synthetic navigation/interaction timings, not field INP or Core Web Vitals certification.',
      'Forced-GC memory snapshots can suggest retention but cannot prove or rule out leaks.',
    ],
    cases: [],
  };
  const taskBase = { ...fixtures.tasks[0] };
  const projectBase = { ...fixtures.projects[0] };
  const noteBase = { ...fixtures.notes[0] };
  const rosterBase = fixtures.members.slice(0, 2);
  function seedTasks(count, board = false) {
    const statuses = ['BACKLOG', 'TODO', 'READY', 'IN_PROGRESS', 'REVIEW', 'DONE', 'CANCELLED'];
    fixtures.tasks.splice(
      0,
      fixtures.tasks.length,
      ...Array.from({ length: count }, (_, i) => ({
        ...taskBase,
        id: 'stress-task-' + i,
        title: 'Stress task ' + String(i).padStart(5, '0'),
        taskKey: 'TASK-' + (i + 1),
        status: board ? statuses[i % statuses.length] : 'BACKLOG',
        boardColumnId: board ? statuses[i % statuses.length] : 'BACKLOG',
        position: i,
        projectId: null,
      })),
    );
  }
  function seedMembers(count) {
    fixtures.members.splice(
      0,
      fixtures.members.length,
      ...rosterBase,
      ...Array.from({ length: count - 2 }, (_, i) => ({
        ...rosterBase[1],
        userId: 'stress-member-' + i,
        username: 'Stress member ' + String(i).padStart(5, '0'),
      })),
    );
  }
  function seedDocuments(fileCount, noteCount) {
    fixtures.setFiles(
      Array.from({ length: fileCount }, (_, i) => ({
        id: 'stress-file-' + i,
        displayName: 'stress-file-' + String(i).padStart(5, '0') + '.txt',
        mimeType: 'text/plain',
        sizeBytes: '1024',
        uploaderId: fixtures.uid,
        createdAt: fixtures.stamp,
        taskId: null,
      })),
    );
    fixtures.notes.splice(
      0,
      fixtures.notes.length,
      ...Array.from({ length: noteCount }, (_, i) => ({
        ...noteBase,
        id: 'stress-note-' + i,
        title: 'Stress note ' + i,
      })),
    );
  }
  function seedProjects(count) {
    fixtures.projects.splice(
      0,
      fixtures.projects.length,
      ...Array.from({ length: count }, (_, i) => ({
        ...projectBase,
        id: 'stress-project-' + i,
        name: 'Stress project ' + i,
        tasks: [],
        milestones: [],
        progress: { total: 0, done: 0 },
      })),
    );
  }
  function seedChat(count) {
    fixtures.chatMessages.splice(
      0,
      fixtures.chatMessages.length,
      ...Array.from({ length: count }, (_, i) => ({
        id: 'stress-message-' + i,
        senderId: 'u2',
        content: 'Stress message ' + i,
        createdAt: new Date(Date.parse(fixtures.stamp) + i * 1000).toISOString(),
      })),
    );
  }
  const frames = () =>
    page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
  async function snapshot() {
    await frames();
    await cdp.send('HeapProfiler.collectGarbage');
    const values = Object.fromEntries(
      (await cdp.send('Performance.getMetrics')).metrics.map((item) => [item.name, item.value]),
    );
    const dom = await page.evaluate(() => ({
      elements: document.querySelectorAll('*').length,
      pageScrollWidth: document.querySelector('.wu-page')?.scrollWidth,
      pageClientWidth: document.querySelector('.wu-page')?.clientWidth,
      documentScrollWidth: document.documentElement.scrollWidth,
      viewport: innerWidth,
      ...window.__stress,
    }));
    return {
      ...dom,
      heapMiB: +(values.JSHeapUsedSize / 2 ** 20).toFixed(2),
      domNodes: values.Nodes,
      documents: values.Documents,
      longTaskCount: dom.longTasks.length,
      longestTaskMs: +Math.max(0, ...dom.longTasks).toFixed(1),
      totalLongTaskMs: +dom.longTasks.reduce((a, b) => a + b, 0).toFixed(1),
      longTasks: undefined,
    };
  }
  async function visit(view, selector) {
    // Each cold-load measurement starts without a saved search from an earlier case.
    await page.evaluate(() => localStorage.clear());
    await page.goto(root + view);
    await page.locator(selector).first().waitFor();
    await frames();
  }
  async function run(id, configuration, action) {
    if (process.env.STRESS_CASES && !process.env.STRESS_CASES.split(',').includes(id)) return;
    const start = performance.now();
    const requestsBefore = state.requests.length;
    const errorsBefore = errors.length;
    state.peakInFlight = state.inFlight;
    const item = { id, ...configuration };
    console.log('[stress] starting ' + id);
    try {
      Object.assign(item, await action());
      item.functionalPass = true;
    } catch (error) {
      item.functionalPass = false;
      item.error = error.message;
      await page
        .screenshot({ path: '/tmp/devup-migration-artifacts/stress-' + id + '.png' })
        .catch(() => {});
    }
    item.elapsedMs = Math.round(performance.now() - start);
    item.requestCount = state.requests.length - requestsBefore;
    item.requestsByPath = Object.fromEntries(
      state.requests.slice(requestsBefore).reduce((counts, entry) => {
        const path =
          entry.method + ' ' + entry.path.replace(/\/messages\/[^/]+\/read$/, '/messages/:id/read');
        counts.set(path, (counts.get(path) ?? 0) + 1);
        return counts;
      }, new Map()),
    );
    item.peakApiRequests = state.peakInFlight;
    item.pageErrors = errors.slice(errorsBefore);
    report.cases.push(item);
    await fs.writeFile(out, JSON.stringify(report, null, 2));
    console.log(
      '[stress] finished ' + id + ': ' + item.elapsedMs + ' ms, passed=' + item.functionalPass,
    );
  }
  await page.goto(root + 'home');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('devup.language', 'en');
    localStorage.setItem('devup.device-theme', 'light');
  });
  seedMembers(100);
  seedProjects(1);
  seedDocuments(20, 20);
  for (const count of [100, 1000, 3000]) {
    seedTasks(count);
    await run('backlog-' + count, { suppliedTasks: count, cpuRate: 1 }, async () => {
      const start = performance.now();
      await visit('backlog', '.wu-task-list-row');
      await page.waitForFunction(
        (count) => document.querySelectorAll('.wu-task-list-row').length === count,
        count,
      );
      const readyMs = Math.round(performance.now() - start);
      const before = await snapshot();
      const target = 'Stress task ' + String(count - 1).padStart(5, '0');
      const inputStart = performance.now();
      await page.getByRole('searchbox', { name: 'Search backlog tasks', exact: true }).fill(target);
      await page.waitForFunction(() => document.querySelectorAll('.wu-task-list-row').length === 1);
      await frames();
      const searchMs = Math.round(performance.now() - inputStart);
      return { readyMs, searchMs, renderedRows: count, ...before };
    });
  }
  seedTasks(1000);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await run('backlog-1000-cpu4', { suppliedTasks: 1000, cpuRate: 4 }, async () => {
    await visit('backlog', '.wu-task-list-row');
    const input = page.getByRole('searchbox', { name: 'Search backlog tasks', exact: true });
    await input.fill('');
    await page.waitForFunction(
      () => document.querySelectorAll('.wu-task-list-row').length === 1000,
    );
    const start = performance.now();
    await input.fill('Stress task 00999');
    await page.waitForFunction(() => document.querySelectorAll('.wu-task-list-row').length === 1);
    await frames();
    return { searchMs: Math.round(performance.now() - start), ...(await snapshot()) };
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  seedTasks(1000, true);
  await run('board-1000', { suppliedTasks: 1000 }, async () => {
    await visit('board', '.wu-board-column');
    await page.waitForFunction(() => document.querySelectorAll('.wu-task-card').length > 500);
    return { cards: await page.locator('.wu-task-card').count(), ...(await snapshot()) };
  });
  seedMembers(1000);
  await run('members-1000', { suppliedMembers: 1000 }, async () => {
    await visit('team', '.wu-team-table tbody tr');
    await page.waitForFunction(
      () => document.querySelectorAll('.wu-team-table tbody tr').length === 1000,
    );
    const start = performance.now();
    await page
      .getByRole('searchbox', { name: 'Search members', exact: true })
      .fill('Stress member 00997');
    await page.waitForFunction(
      () => document.querySelectorAll('.wu-team-table tbody tr').length === 1,
    );
    await frames();
    const searchMs = Math.round(performance.now() - start);
    await page.getByRole('searchbox', { name: 'Search members', exact: true }).fill('');
    return { searchMs, ...(await snapshot()) };
  });
  seedMembers(100);
  seedProjects(300);
  await run('projects-300', { suppliedProjects: 300 }, async () => {
    await visit('projects', '.wu-project-card');
    await page.waitForFunction(() => document.querySelectorAll('.wu-project-card').length === 300);
    return { ...(await snapshot()) };
  });
  seedProjects(1);
  seedDocuments(2000, 500);
  state.delayMs = 150;
  await run('files-2000-latency150', { suppliedFiles: 2000, perApiDelayMs: 150 }, async () => {
    const start = performance.now();
    const offset = state.requests.length;
    await visit('files', '.wu-file-card, .wu-files-table tbody tr');
    await page
      .getByRole('searchbox', { name: 'Search files', exact: true })
      .fill('stress-file-01999');
    await page.getByText('stress-file-01999.txt', { exact: true }).first().waitFor();
    return {
      readyAndSearchMs: Math.round(performance.now() - start),
      metadataRequests: state.requests
        .slice(offset)
        .filter((item) => item.path.endsWith('/files') && item.method === 'GET').length,
      ...(await snapshot()),
    };
  });
  await run('notes-500-latency150', { suppliedNotes: 500, perApiDelayMs: 150 }, async () => {
    const start = performance.now();
    await visit('notes', '.wu-note-gradient-card');
    await page
      .getByRole('searchbox', { name: 'Search notes', exact: true })
      .fill('Stress note 499');
    await page.getByText('Stress note 499', { exact: true }).first().waitFor();
    return { readyAndSearchMs: Math.round(performance.now() - start), ...(await snapshot()) };
  });
  state.delayMs = 0;
  seedTasks(100);
  seedDocuments(20, 20);
  seedChat(300);
  await run('chat-300-history', { suppliedMessages: 300 }, async () => {
    await visit('chat', '.wu-message');
    for (let count = 30; count < 300; count += 30) {
      await page.getByRole('button', { name: 'Load older messages', exact: true }).click();
      await page.waitForFunction(
        (count) => document.querySelectorAll('.wu-message').length >= count,
        count + 30,
      );
    }
    return { renderedMessages: await page.locator('.wu-message').count(), ...(await snapshot()) };
  });
  await run(
    'chat-burst-200-plus-40-duplicates',
    { uniqueIncoming: 200, duplicateEvents: 40 },
    async () => {
      const offset = state.requests.length;
      const start = performance.now();
      for (let i = 0; i < 200; i++) {
        const message = {
          id: 'stress-live-' + i,
          workspaceId: fixtures.wid,
          senderId: 'u2',
          content: 'Live burst ' + i,
          createdAt: new Date(Date.parse(fixtures.stamp) + (300 + i) * 1000).toISOString(),
        };
        fixtures.chatMessages.push(message);
        fixtures.emit('workspace-message.created', message);
        if (i % 5 === 0) fixtures.emit('workspace-message.created', message);
      }
      await page.waitForFunction(() => document.querySelectorAll('.wu-message').length === 500);
      await frames();
      const readyMs = Math.round(performance.now() - start);
      await page.waitForFunction(() => document.querySelectorAll('.wu-message').length === 500);
      const requests = state.requests.slice(offset);
      return {
        readyMs,
        renderedMessages: 500,
        markReadRequests: requests.filter((item) => item.path.endsWith('/read')).length,
        ...(await snapshot()),
      };
    },
  );
  await run('chat-background-outage', { injectedStatus: 503 }, async () => {
    state.failureSuffix = '/messages';
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page
      .getByText('Could not refresh messages. Your conversation is still available.', {
        exact: true,
      })
      .waitFor();
    assert.equal(await page.locator('.wu-message').count(), 500);
    state.failureSuffix = '';
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page
      .getByText('Could not refresh messages. Your conversation is still available.', {
        exact: true,
      })
      .waitFor({ state: 'hidden' });
    return { retainedMessages: 500, ...(await snapshot()) };
  });
  state.failureSuffix = '';
  seedChat(30);
  await page.setViewportSize({ width: 375, height: 812 });
  await run(
    'mobile-long-name-members-1000',
    { suppliedMembers: 1000, viewport: '375x812' },
    async () => {
      seedMembers(1000);
      fixtures.members[2].username = 'UnbrokenLongMemberName'.repeat(12);
      await visit('team', '.wu-team-table tbody tr');
      const data = await snapshot();
      assert.ok(data.documentScrollWidth <= data.viewport + 1);
      return data;
    },
  );
  seedMembers(100);
  await page.setViewportSize({ width: 1440, height: 950 });
  await visit('home', '.wu-page h1');
  const memoryCycles = Math.max(1, Math.min(50, Number(process.env.STRESS_CYCLES || 4)));
  await run(
    'spa-memory-' + memoryCycles * 6 + '-transitions',
    { transitions: memoryCycles * 6, suppliedTasks: 100, suppliedFiles: 20 },
    async () => {
      const first = await snapshot();
      const samples = [];
      const views = ['backlog', 'files', 'chat', 'analytics', 'settings', 'home'];
      for (let cycle = 0; cycle < memoryCycles; cycle++) {
        for (const view of views) {
          const label = {
            backlog: 'Backlog',
            files: 'Files',
            chat: 'Chat',
            analytics: 'Analytics',
            settings: 'Settings',
            home: 'Home',
          }[view];
          await page
            .locator('.wu-nav-item')
            .filter({ hasText: new RegExp('^' + label + '$') })
            .click();
          await page.waitForFunction(
            (label) =>
              document
                .querySelector('.wu-nav-item[aria-current="page"]')
                ?.getAttribute('aria-label') === label,
            label,
          );
          await page.waitForFunction(() => !document.querySelector('.wu-page .wu-loading-panel'));
          if (view === 'chat') await page.locator('.wu-message').first().waitFor();
          if (view === 'files')
            await page.locator('.wu-files-table tbody tr, .wu-file-card').first().waitFor();
          await frames();
        }
        samples.push(await snapshot());
      }
      return {
        baseline: first,
        samples,
        retainedHeapMiB: +(samples.at(-1).heapMiB - first.heapMiB).toFixed(2),
      };
    },
  );
  await run('rapid-filter-typing-1000', { suppliedTasks: 1000 }, async () => {
    seedTasks(1000);
    await visit('backlog', '.wu-task-list-row');
    const input = page.getByRole('searchbox', { name: 'Search backlog tasks', exact: true });
    const value = 'Stress task 00999';
    const start = performance.now();
    await input.pressSequentially(value, { delay: 0 });
    await page.waitForFunction(() => document.querySelectorAll('.wu-task-list-row').length === 1);
    assert.equal(await input.inputValue(), value, 'Fast typing loses no characters');
    return { typingAndResultMs: Math.round(performance.now() - start), ...(await snapshot()) };
  });
  await run('rapid-navigation-24', { transitions: 24, perApiDelayMs: 500 }, async () => {
    seedTasks(100);
    state.delayMs = 500;
    try {
      await visit('home', '.wu-page h1');
      const start = performance.now();
      for (let index = 0; index < 24; index++) {
        const label = ['Backlog', 'Files', 'Chat', 'Notes', 'Settings', 'Home'][index % 6];
        await page
          .locator('.wu-nav-item')
          .filter({ hasText: new RegExp('^' + label + '$') })
          .click();
      }
      await page.waitForFunction(
        () => document.querySelector('.wu-page h1')?.textContent?.trim() === 'Home',
      );
      const deadline = Date.now() + 10_000;
      while (state.inFlight && Date.now() < deadline)
        await new Promise((resolve) => setTimeout(resolve, 25));
      await frames();
      assert.equal(
        await page.locator('.wu-nav-item[aria-current=page]').getAttribute('aria-label'),
        'Home',
        'Latest navigation wins',
      );
      return {
        transitionsAndSettleMs: Math.round(performance.now() - start),
        ...(await snapshot()),
      };
    } finally {
      state.delayMs = 0;
    }
  });
  report.pageErrors = errors;
  report.unknownFixtureRequests = unknown;
  report.apiRequests = {
    total: state.requests.length,
    byMethod: Object.fromEntries(
      ['GET', 'POST', 'PATCH', 'DELETE'].map((method) => [
        method,
        state.requests.filter((item) => item.method === method).length,
      ]),
    ),
  };
  report.summary = {
    scenarios: report.cases.length,
    passed: report.cases.filter((item) => item.functionalPass).length,
    failed: report.cases.filter((item) => !item.functionalPass).length,
  };
  await fs.writeFile(out, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report.summary));
  console.log('Stress evidence: ' + out);
  assert.ok(report.cases.length > 0, 'At least one stress scenario must run');
  assert.equal(report.summary.failed, 0, 'Functional stress scenarios must pass');
  assert.deepEqual(errors, [], 'No browser exceptions');
  assert.deepEqual(unknown, [], 'All API traffic stays within the fixtures');
}
