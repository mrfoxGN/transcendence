import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { scanAccessibility, finishAccessibility } from './a11y/scan.mjs';

export async function verifyNotifications(
  page,
  { root, uid, profile, emit, renew, setFailure, setDelay, reads, writes },
) {
  const folder = '/tmp/devup-notifications';
  await fs.mkdir(folder, { recursive: true });
  const card = (kind) => page.locator('.wu-notification-toast[data-kind="' + kind + '"]');
  const any = page.locator('.wu-notification-toast');
  async function poll() {
    await page.waitForTimeout(1100);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForTimeout(250);
  }
  async function dismiss(kind) {
    await card(kind).getByRole('button', { name: 'Dismiss notification', exact: true }).click();
  }
  async function snapshot(name) {
    await any.hover();
    await page.screenshot({ path: folder + '/' + name + '.png' });
    await scanAccessibility(page, 'toast-' + name);
  }
  const baseline = page.waitForResponse((response) =>
    response.url().endsWith('/api/friendships/requests'),
  );
  await page.goto(root + 'home');
  await baseline;
  await page.waitForTimeout(200);
  assert.equal(
    await card('friend-request').count(),
    0,
    'Initial pending requests do not replay as new arrivals',
  );
  renew('add');
  await poll();
  await card('friend-request').waitFor();
  assert.match(await card('friend-request').innerText(), /Maya Chen/);
  await snapshot('friend-request-light');
  await poll();
  assert.equal(
    await card('friend-request').count(),
    1,
    'Repeated snapshots do not duplicate a request',
  );
  await card('friend-request').locator('.wu-message-toast-open').click();
  await page.waitForURL('**page=chat#people-received');
  const people = page.getByRole('dialog', { name: 'People', exact: true });
  await people.waitFor();
  assert.equal(
    await people.getByRole('tab', { name: /Received/ }).getAttribute('aria-selected'),
    'true',
  );
  await people.getByText('Maya Chen', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await page.reload();
  await page.locator('.workspace-app').waitFor();
  await page.waitForTimeout(300);
  assert.equal(
    await card('friend-request').count(),
    0,
    'Dismissed/opened requests stay deduplicated after reload',
  );
  renew('incoming');
  await poll();
  await card('friend-request').waitFor();
  setDelay(350);
  const accepted = page.waitForRequest((request) => request.url().endsWith('/accept'));
  await card('friend-request').getByRole('button', { name: 'Accept', exact: true }).click();
  assert.ok(
    await card('friend-request').getByRole('button', { name: 'Decline', exact: true }).isDisabled(),
    'Actions cannot submit concurrently',
  );
  assert.equal((await accepted).method(), 'POST');
  await card('success').waitFor();
  setDelay(0);
  assert.match(await card('success').innerText(), /Friend request accepted/);
  await snapshot('success-light');
  await dismiss('success');
  renew('decline');
  await poll();
  await card('friend-request').waitFor();
  setFailure('server');
  await card('friend-request').getByRole('button', { name: 'Decline', exact: true }).click();
  await card('error').waitFor();
  assert.equal(await any.count(), 1, 'Only the latest popup is displayed');
  assert.equal(
    await card('error').locator('.wu-message-toast-track').count(),
    1,
    'Errors use a short, pausable display timer',
  );
  await card('error').hover();
  await page.waitForTimeout(4700);
  assert.ok(await card('error').isVisible(), 'Hover pauses the error timer');
  await snapshot('error-light');
  await dismiss('error');
  assert.equal(await any.count(), 0, 'An older request never replays');
  renew('decline');
  await poll();
  await card('friend-request').waitFor();
  await card('friend-request').getByRole('button', { name: 'Decline', exact: true }).click();
  await card('success').waitFor();
  await dismiss('success');
  assert.ok(writes.some((write) => write.path.endsWith('/accept') && write.method === 'POST'));
  assert.ok(writes.some((write) => write.path.endsWith('/reject') && write.method === 'POST'));
  renew('decline');
  await poll();
  await card('friend-request').waitFor();
  setFailure('conflict');
  await card('friend-request').getByRole('button', { name: 'Accept', exact: true }).click();
  await card('warning').waitFor();
  assert.equal(
    await card('warning').locator('.wu-message-toast-track').count(),
    1,
    'Warnings use the shared short display timer',
  );
  await snapshot('warning-light');
  await dismiss('warning');
  // Queue a message, then a failed explicit preference action. The error must not overlap it.
  await page.goto(root + 'home');
  await page.locator('.workspace-app').waitFor();
  await page.waitForTimeout(500);
  emit('queued-message');
  await card('message').waitFor();
  await snapshot('message-light');
  if (await card('message').count()) await dismiss('message');
  let failTheme = true;
  await page.route('**/api/users/' + uid, (route) => {
    const request = route.request();
    if (request.method() === 'PATCH' && request.postDataJSON()?.theme && failTheme) {
      failTheme = false;
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Fixture save failure' }),
      });
    }
    return route.fallback();
  });
  await page.locator('.wu-profile-trigger').click();
  await page.locator('.wu-profile-theme summary').click();
  await page.getByRole('radio', { name: 'Dark', exact: true }).click();
  await card('error').waitFor();
  assert.equal(await any.count(), 1);
  assert.equal(
    await page.locator('.wu-notification-queued').count(),
    0,
    'There is no popup backlog',
  );
  await card('error').getByRole('button', { name: 'Try again', exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector('.workspace-app')?.getAttribute('data-theme') === 'dark',
  );
  emit('fresh-after-retry');
  await card('message').waitFor();
  await page.keyboard.press('Escape');
  await card('message').hover();
  await snapshot('message-dark');
  await dismiss('message');
  // The same warning and error treatments fit a phone and a native modal.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(root + 'files');
  await page.locator('input[type=file]').setInputFiles({
    name: 'too-large.zip',
    mimeType: 'application/zip',
    buffer: Buffer.alloc(11 * 1024 * 1024),
  });
  await card('warning').waitFor();
  let box = await card('warning').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y <= 20);
  await snapshot('warning-dark-mobile');
  await dismiss('warning');
  await page.goto(root + 'projects');
  await page.getByRole('button', { name: 'New project', exact: true }).click();
  await page.getByRole('dialog').waitFor();
  // Force only this supported save to fail, so the real error bridge is exercised inside a dialog.
  await page.route('**/api/workspaces/*/projects', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Could not save the change.' }),
        })
      : route.fallback(),
  );
  await page
    .getByRole('dialog')
    .getByRole('textbox', { name: 'Name', exact: true })
    .fill('Notification test project');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Create project', exact: true })
    .click();
  await card('error').waitFor();
  assert.ok(
    await card('error').evaluate((el) => !!el.closest('dialog[open]')),
    'Error is in the active modal top layer',
  );
  box = await card('error').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y <= 20);
  await snapshot('error-dark-mobile-dialog');
  await dismiss('error');
  await page.keyboard.press('Escape');
  // Install before navigation so the shell creates its interval under the test clock.
  await page.clock.install();
  await page.goto(root + 'home');
  await page.locator('.workspace-app').waitFor();
  // Retry-After is respected by the background poll; offline/hidden tabs do not issue reads.
  setFailure('rate');
  const rateResponse = page.waitForResponse(
    (response) => response.url().endsWith('/api/friendships/requests') && response.status() === 429,
  );
  await poll();
  await rateResponse;
  await page.waitForTimeout(200);
  const limited = reads();
  await page.clock.fastForward(30000);
  await page.waitForTimeout(150);
  assert.equal(reads(), limited, 'Rate-limited polling backs off');
  await page.clock.fastForward(30000);
  await page.waitForTimeout(150);
  assert.equal(reads(), limited, 'Retry-After applies beyond one interval');
  setFailure('');
  await page.clock.fastForward(61000);
  await page.waitForTimeout(200);
  assert.ok(reads() > limited, 'Polling resumes after Retry-After');
  await page.evaluate(() =>
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }),
  );
  const hiddenReads = reads();
  await page.clock.fastForward(60000);
  await page.waitForTimeout(150);
  assert.equal(reads(), hiddenReads, 'Hidden tabs do not poll friendship requests');
  await page.evaluate(() =>
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    }),
  );
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }),
  );
  const offlineReads = reads();
  await page.clock.fastForward(60000);
  await page.waitForTimeout(150);
  assert.equal(reads(), offlineReads, 'Offline tabs do not poll friendship requests');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
    window.dispatchEvent(new Event('online'));
  });
  await page.waitForTimeout(200);
  assert.ok(reads() > offlineReads, 'Reconnect catches up');
  await finishAccessibility();
  await fs.writeFile(
    folder + '/summary.json',
    JSON.stringify(
      {
        result: 'passed',
        checks:
          'baseline/session dedupe, renewed requests, Received navigation, accept/decline, pending guard, failures/conflicts, latest-only popups, theme retry, modal/mobile, Retry-After and hidden/offline guards',
      },
      null,
      2,
    ),
  );
  console.log('Unified notifications and friendship-request workflows passed');
}
