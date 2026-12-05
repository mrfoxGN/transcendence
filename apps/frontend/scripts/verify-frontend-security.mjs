import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
import { chromium } from '@playwright/test';
const compile = async (file) =>
  ts.transpileModule(await fs.readFile(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
const exports = {};
vm.runInNewContext(await compile('../src/shared/security/safe-url.ts'), { exports, URL });
for (const value of [
  'javascript:alert(1)',
  'java\nscript:alert(1)',
  'data:text/html,<script>alert(1)</script>',
  'vbscript:msgbox(1)',
  '//evil.test',
  'https://user:password@evil.test',
  'file:///etc/passwd',
  'blob:https://example.test/id',
  '&#106;avascript:alert(1)',
]) {
  assert.equal(exports.safeExternalUrl(value), undefined, value);
  assert.equal(exports.safeImageUrl(value), undefined, value);
}
assert.equal(
  exports.safeExternalUrl('https://example.test/a?x=1&y=2'),
  'https://example.test/a?x=1&y=2',
);
assert.equal(exports.safeExternalUrl('http://example.test', { httpsOnly: true }), undefined);
assert.equal(
  exports.safeExternalUrl('mailto:hello@example.test', { allowMailto: true }),
  'mailto:hello@example.test',
);
assert.equal(exports.safeExternalUrl('mailto:hello@example.test'), undefined);
assert.equal(
  exports.safeImageUrl('/avatars/portrait-1-light.png'),
  '/avatars/portrait-1-light.png',
);
assert.equal(exports.safeImageUrl('/\\evil.test/avatar.png'), undefined);
assert.equal(exports.safeImageUrl('data:image/svg+xml;base64,PHN2Zy8+'), undefined);
assert.equal(
  exports.safeImageUrl('data:image/jpeg;base64,/9j/2Q=='),
  'data:image/jpeg;base64,/9j/2Q==',
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  args: ['--no-sandbox'],
});
try {
  const page = await browser.newPage();
  await page.addScriptTag({
    content: await fs.readFile(
      new URL('../node_modules/dompurify/dist/purify.min.js', import.meta.url),
      'utf8',
    ),
  });
  await page.addScriptTag({
    content:
      'window.exports={};window.require=()=>window.DOMPurify;' +
      (await compile('../src/shared/security/note-paste.ts')),
  });
  const result = await page.evaluate(() => {
    const dirty =
      '<h2>Heading</h2><p><strong>Bold</strong> <em>Italic</em> <a href="https://example.test/">Safe</a><a href="jav&#97;script:alert(1)">Bad</a></p><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Task</p></li></ul><img src=x onerror="alert(1)"><svg onload="alert(1)"></svg><math><mtext>bad</mtext></math><iframe srcdoc="bad"></iframe><script>alert(1)</script><p id="root" style="position:fixed" onclick="alert(1)">Text</p>';
    const clean = window.exports.sanitizeNotePaste(dirty);
    const document = new DOMParser().parseFromString(clean, 'text/html');
    return {
      clean,
      bad: document.querySelectorAll('script,iframe,img,svg,math,[onclick],[onerror],[style],[id]')
        .length,
      links: [...document.querySelectorAll('a')].map((a) => a.getAttribute('href')),
      task: document.querySelector('li')?.getAttribute('data-checked'),
    };
  });
  assert.equal(result.bad, 0);
  assert.deepEqual(result.links, ['https://example.test/', null]);
  assert.equal(result.task, 'true');
  for (const formatting of ['<h2>Heading</h2>', '<strong>Bold</strong>', '<em>Italic</em>'])
    assert(result.clean.includes(formatting));
  console.log(
    'Frontend security unit checks passed: malicious URL schemes, avatar policies, pasted HTML sanitization, safe links, formatting, and task-list metadata.',
  );
} finally {
  await browser.close();
}
