import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { pickOption } from './select-control.mjs';

export async function verifyResponsiveWorkspace(page, root) {
  const folder = '/tmp/devup-responsive/workspace';
  await fs.mkdir(folder, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(root + 'board');
  await page.locator('.wu-board-grouped-list').waitFor();
  assert.equal(
    await page.locator('.wu-board-section').count(),
    0,
    'Phone defaults to a grouped list',
  );
  const task = page.locator('.wu-board-list-open').first();
  await task.click();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() =>
    document.activeElement?.classList.contains('wu-board-list-open'),
  );
  await page.getByRole('button', { name: 'Move Polish mobile layout', exact: true }).click();
  const modal = page.getByRole('alertdialog');
  await modal.waitFor();
  await pickOption(page, page.getByRole('combobox', { name: 'Destination column', exact: true }), {
    label: 'Ready',
  });
  const request = page.waitForRequest(
    (req) => req.method() === 'POST' && req.url().includes('/transition'),
  );
  await modal.getByRole('button', { name: 'Move task', exact: true }).click();
  const transition = await request;
  assert.equal(
    transition.postDataJSON().toStatus,
    'READY',
    'List movement uses the existing transition API',
  );
  await modal.waitFor({ state: 'detached' });
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.locator('.wu-board-section').waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.wu-board-grouped-list').waitFor();
  await pickOption(
    page,
    page.getByRole('combobox', { name: 'Board layout', exact: true }),
    'board',
  );
  await page.locator('.wu-board-section').waitFor();
  await pickOption(page, page.getByRole('combobox', { name: 'Board layout', exact: true }), 'list');
  await page.locator('.wu-board-grouped-list').waitFor();
  await page.goto(root + 'files');
  await page.getByRole('heading', { name: 'Recent files', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Filters and sorting', exact: true }).click();
  await page.getByRole('dialog', { name: 'Filters and sorting', exact: true }).waitFor();
  await pickOption(page, page.getByRole('combobox', { name: 'Sort by', exact: true }), 'name');
  await page.getByRole('button', { name: 'Images', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click();
  assert.ok(
    await page.getByRole('heading', { name: 'Recent files', exact: true }).isVisible(),
    'Recent files remain independent of category',
  );
  await page.getByRole('button', { name: /Filters and sorting/ }).click();
  assert.equal(
    await page.getByRole('button', { name: 'Images', exact: true }).getAttribute('aria-pressed'),
    'true',
  );
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  assert.ok(
    await page.getByRole('combobox', { name: 'Sort by', exact: true }).isVisible(),
    'Resize restores inline filters',
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(root + 'activity');
  await page.getByRole('button', { name: 'Filters and sorting', exact: true }).click();
  const filters = page.getByRole('dialog');
  await filters.waitFor();
  await filters.getByLabel('From', { exact: true }).fill('2026-11-20');
  await filters.getByLabel('Through', { exact: true }).fill('2026-11-01');
  await filters.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Choose valid dates' }).waitFor();
  await page.goto(root + 'analytics');
  await page.getByRole('combobox', { name: 'Chart section', exact: true }).waitFor();
  assert.ok(await page.getByRole('heading', { name: 'Task completion', exact: true }).isVisible());
  assert.equal(
    await page.getByRole('heading', { name: 'Workload by member', exact: true }).count(),
    0,
  );
  await pickOption(
    page,
    page.getByRole('combobox', { name: 'Chart section', exact: true }),
    'workload',
  );
  await page.getByRole('heading', { name: 'Workload by member', exact: true }).waitFor();
  await pickOption(page, page.getByRole('combobox', { name: 'Chart section', exact: true }), 'all');
  await page.getByRole('heading', { name: 'Task completion', exact: true }).waitFor();
  await page.setViewportSize({ width: 768, height: 1024 });
  assert.ok(await page.getByRole('heading', { name: 'Task completion', exact: true }).isVisible());
  await page.setViewportSize({ width: 390, height: 430 });
  await page.goto(root + 'chat');
  await page.locator('.wu-chat-composer').waitFor();
  await page.locator('.wu-chat-composer textarea').focus();
  const composer = await page.locator('.wu-chat-composer').boundingBox();
  assert.ok(
    composer.y >= 0 && composer.y + composer.height <= 431,
    'Composer fits the shortened mobile viewport',
  );
  const records = [];
  for (const [device, width, height] of [
    ['phone', 390, 844],
    ['tablet', 768, 1024],
  ]) {
    await page.setViewportSize({ width, height });
    for (const view of [
      'home',
      'projects',
      'backlog',
      'board',
      'chat',
      'files',
      'notes',
      'team',
      'analytics',
      'activity',
      'github',
      'settings',
    ]) {
      await page.goto(root + view);
      await page.locator('.workspace-app #main').waitFor();
      await page.waitForTimeout(180);
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        device + ' ' + view + ' outer reflow',
      );
      await page.screenshot({ path: folder + '/' + device + '-' + view + '.png' });
      records.push({ device, view });
    }
  }
  await fs.writeFile(
    folder + '/summary.json',
    JSON.stringify(
      {
        checks:
          'mobile board/details/transition, viewport changes, filters and retained state, date validation, chart selection, 24 responsive page captures',
        records,
      },
      null,
      2,
    ),
  );
  console.log('Responsive workspace workflows and 24 phone/tablet views passed');
}
