import assert from 'node:assert/strict';

// Exercise real rendering and the paste/save/reload boundary with isolated API fixtures.
export async function verifyFrontendXss({
  page,
  root,
  notes,
  files,
  members,
  errors,
  profile,
  chatMessages,
}) {
  await page.addInitScript(() => {
    window.__xssRuns = 0;
  });
  const payload = '<img src=x onerror="window.__xssRuns++">';
  members[1].username = payload;
  members[1].avatarUrl = 'javascript:window.__xssRuns++';
  files[0].displayName = payload;
  notes[0].title = 'Security regression';
  notes[0].content =
    '**Bold survives** and *italic survives*\n\n[Safe link](https://example.com)\n\n[Unsafe link](javascript:window.__xssRuns++)\n\n' +
    payload;
  for (const theme of ['light', 'dark']) {
    profile.theme = theme;
    await page.goto(root + 'notes');
    await page.getByRole('button', { name: 'Security regression', exact: true }).click();
    const preview = page.locator('.wu-note-rich-editor--reading');
    await preview.waitFor();
    assert.equal(await preview.locator('strong').innerText(), 'Bold survives');
    assert.equal(await preview.locator('em').innerText(), 'italic survives');
    assert.equal(await preview.locator('a[href^="javascript:"]').count(), 0);
    assert.equal(await preview.locator('img,script,iframe,svg,[onerror]').count(), 0);
    assert.equal(await preview.locator('a[href="https://example.com"]').count(), 1);
    await page.getByRole('button', { name: 'Close details', exact: true }).click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
  }
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Title', exact: true })
    .fill('Pasted security regression');
  const editor = page.getByRole('textbox', { name: 'Note content', exact: true });
  await editor.focus();
  await editor.evaluate((node) => {
    const data = new DataTransfer();
    data.setData(
      'text/html',
      '<p><strong>Pasted bold</strong> <em>Pasted italic</em><a href="https://example.com">Safe</a><a href="javascript:window.__xssRuns++">Unsafe</a><img src=x onerror="window.__xssRuns++"><script>window.__xssRuns++</script></p>',
    );
    node.dispatchEvent(
      new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }),
    );
  });
  await editor.locator('strong').waitFor();
  assert.equal(await editor.locator('img,script,[onerror],a[href^="javascript:"]').count(), 0);
  const saved = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/notes'),
  );
  await page.getByRole('button', { name: 'Create note', exact: true }).click();
  await saved;
  await page.goto(root + 'notes');
  await page.getByRole('button', { name: 'Pasted security regression', exact: true }).click();
  const persisted = page.locator('.wu-note-rich-editor--reading');
  await persisted.locator('strong').waitFor();
  assert.equal(await persisted.locator('em').innerText(), 'Pasted italic');
  assert.equal(await persisted.locator('img,script,[onerror],a[href^="javascript:"]').count(), 0);
  assert.equal(await page.evaluate(() => window.__xssRuns), 0);
  await page.route('**/api/workspaces/*/files/*/download', (route) =>
    route.fulfill({ body: payload, contentType: 'text/plain' }),
  );
  await page.goto(root + 'files');
  await page.locator('.wu-list-item-name').filter({ hasText: payload }).waitFor();
  await page.locator('.wu-list-item-name').filter({ hasText: 'Release.txt' }).click();
  await page.locator('.wu-file-preview pre').waitFor();
  assert.equal(await page.locator('.wu-file-preview pre').innerText(), payload);
  assert.equal(await page.locator('.wu-file-preview img, .wu-file-preview iframe').count(), 0);
  await page.goto(root + 'team');
  await page.getByText(payload, { exact: true }).first().waitFor();
  assert.equal(await page.locator('img[src^="javascript:"]').count(), 0);
  chatMessages[17].content = payload;
  await page.goto(root + 'chat');
  await page.getByText(payload, { exact: true }).first().waitFor();
  assert.equal(await page.locator('[onerror]').count(), 0);
  assert.equal(await page.evaluate(() => window.__xssRuns), 0);
  await page.route('**/api/tasks/*/comments**', (route) =>
    route.fulfill({
      json: [
        {
          id: 'xss-comment',
          authorId: members[0].userId,
          content: payload,
          createdAt: new Date().toISOString(),
        },
      ],
    }),
  );
  await page.goto(root + 'board');
  await page.locator('.wu-task-card').first().click();
  await page.locator('.wu-task-comments').getByText(payload, { exact: true }).waitFor();
  assert.equal(await page.locator('.wu-task-comments [onerror]').count(), 0);
  await page.route('**/api/workspaces/*/github/repository', (route) =>
    route.fulfill({
      json: {
        repositoryUrl: 'javascript:window.__xssRuns++',
        owner: 'example',
        name: 'devup',
        defaultBranch: 'main',
        description: 'Security fixture',
        isPrivate: false,
      },
    }),
  );
  await page.goto(root + 'github');
  await page.locator('a[aria-disabled="true"]').first().waitFor();
  assert.equal(await page.locator('a[href^="javascript:"]').count(), 0);
  assert.equal(await page.evaluate(() => window.__xssRuns), 0);
  assert.deepEqual(errors, []);
  console.log(
    'Frontend XSS regression passed: notes paste/save/reload, safe formatting/links, messages, comments, names, filenames, text previews, and API links.',
  );
}
