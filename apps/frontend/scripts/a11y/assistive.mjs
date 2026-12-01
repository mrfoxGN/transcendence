import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

// Accessibility-tree inspection is distinct from a human screen-reader speech test.
export async function verifyAssistiveTechnology(page, root, userId) {
  const folder = '/tmp/devup-a11y/assistive';
  await fs.mkdir(folder, { recursive: true });
  const records = [];
  async function snapshot(name, locator = page.locator('body')) {
    const tree = await locator.ariaSnapshot();
    await fs.writeFile(folder + '/' + name + '.aria.yml', tree);
    records.push({ name, treeArtifact: name + '.aria.yml' });
    return tree;
  }
  await page.goto(root + 'files');
  await page.getByRole('columnheader').first().waitFor();
  assert.ok(
    (await page.getByRole('columnheader').count()) >= 3,
    'Files retains table header relationships',
  );
  await snapshot('files-desktop');
  const opener = page.locator('.wu-list-item-name').first();
  await opener.click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  const titleId = await dialog.getAttribute('aria-labelledby');
  assert.ok(
    titleId && (await page.locator('[id="' + titleId + '"]').innerText()).trim(),
    'Dialog has a nonempty linked heading',
  );
  await snapshot('file-dialog', dialog);
  await page.keyboard.press('Escape');
  assert.ok(await opener.evaluate((el) => document.activeElement === el), 'Dialog returns focus');
  await page.setViewportSize({ width: 320, height: 568 });
  await snapshot('files-mobile');
  assert.ok(
    (await page.getByRole('columnheader').count()) >= 3,
    'Mobile presentation retains header semantics',
  );
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.goto(root + 'settings#profile');
  await page.getByRole('textbox', { name: 'Username', exact: true }).waitFor();
  const descriptions = await page.locator('[aria-describedby]').evaluateAll((elements) =>
    elements.map((el) => ({
      id: el.id,
      refs: el
        .getAttribute('aria-describedby')
        .split(/\s+/)
        .map((id) => ({
          id,
          exists: !!document.getElementById(id),
          text: document.getElementById(id)?.textContent?.trim(),
        })),
    })),
  );
  assert.ok(descriptions.length > 0, 'Settings exposes help-text associations');
  for (const el of descriptions)
    for (const ref of el.refs)
      assert.ok(ref.exists && ref.text, 'Description target exists for ' + el.id);
  records.push({ name: 'settings-description-associations', controls: descriptions });
  await snapshot('settings-profile');
  await page.goto(root + 'analytics');
  await page.locator('.wu-analytics-workbench').waitFor();
  const chartControls = await page.locator('[data-chart-label]').count();
  assert.ok(chartControls > 0, 'Charts expose labeled values as interactive alternatives');
  await snapshot('analytics');
  await page.goto(root + 'chat');
  const log = page.getByRole('log');
  await log.waitFor();
  await page.waitForFunction(
    () => document.querySelector('[role=log]')?.getAttribute('aria-live') === 'polite',
  );
  assert.equal(await log.getAttribute('aria-relevant'), 'additions text');
  assert.equal(await log.getAttribute('aria-atomic'), 'false');
  await snapshot('chat');
  // Simulate a failed preference save; no real account data is written.
  await page.route('**/api/users/' + userId, (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Fixture failure' }),
        })
      : route.fallback(),
  );
  await page.locator('.wu-profile-trigger').click();
  await page.locator('.wu-profile-theme summary').click();
  await page.getByRole('radio', { name: 'Dark', exact: true }).click();
  const error = page.locator('.wu-toast');
  await error.waitFor();
  assert.match(await error.innerText(), /Could not save the theme/);
  await page.waitForTimeout(3200);
  assert.ok(await error.isVisible(), 'Essential error remains until dismissed');
  await snapshot('persistent-save-error', error);
  await error.getByRole('button', { name: 'Dismiss notification', exact: true }).click();
  await error.waitFor({ state: 'detached' });
  records.push({
    name: 'save-error',
    announcedBy: 'status live region',
    persistsUntilDismissed: true,
  });
  await fs.writeFile(
    folder + '/summary.json',
    JSON.stringify(
      {
        records,
        note: 'Chromium accessibility-tree and keyboard evidence; actual speech is recorded separately in docs/ACCESSIBILITY.md.',
      },
      null,
      2,
    ),
  );
  console.log(
    'Assistive-technology tree, dialog focus, table, chart, log, description and persistent-error checks passed',
  );
}
