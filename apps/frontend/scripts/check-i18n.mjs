import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
const root = path.resolve(import.meta.dirname, '..');
function load(relative) {
  const filename = path.resolve(root, relative);
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('exports', 'require', code)(exports, (request) =>
    load(path.relative(root, path.resolve(path.dirname(filename), request + '.ts'))),
  );
  return exports;
}
const { dictionaries } = load('src/shared/i18n/messages.ts');
const { uiMessages } = load('src/shared/i18n/ui-messages.ts');
const placeholders = (value) => [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
for (const language of ['fr', 'es']) {
  assert.deepEqual(
    Object.keys(dictionaries[language]).sort(),
    Object.keys(dictionaries.en).sort(),
    `${language} key parity`,
  );
  for (const [key, source] of Object.entries(dictionaries.en)) {
    assert.ok(dictionaries[language][key]?.trim(), `${language}: ${key}`);
    assert.deepEqual(
      placeholders(dictionaries[language][key]),
      placeholders(source),
      `${language}: ${key} placeholders`,
    );
  }
}
for (const [key, pair] of Object.entries(uiMessages)) {
  assert.equal(pair.length, 2, key);
  for (const [index, translation] of pair.entries()) {
    assert.ok(translation.trim(), key);
    assert.deepEqual(placeholders(translation), placeholders(key), `${index}: ${key} placeholders`);
  }
}
function files(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((item) =>
      item.isDirectory() ? files(path.join(dir, item.name)) : [path.join(dir, item.name)],
    );
}
const missing = [];
const uiAttributes = new Set([
  'title',
  'aria-label',
  'alt',
  'placeholder',
  'label',
  'description',
  'detail',
  'hint',
  'heading',
  'caption',
  'note',
  'action',
  'actionLabel',
  'confirmLabel',
  'busyLabel',
  'emptyLabel',
]);
for (const file of files(path.join(root, 'src')).filter((file) => file.endsWith('.tsx'))) {
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  function inspect(node) {
    let copy;
    if (ts.isJsxText(node)) copy = node.text.replace(/\s+/g, ' ').trim();
    if (
      ts.isJsxAttribute(node) &&
      uiAttributes.has(node.name.getText(source)) &&
      node.initializer &&
      ts.isStringLiteral(node.initializer)
    )
      copy = node.initializer.text;
    if (
      copy &&
      !/^(https?:\/\/|[^ ]+@[^ ]+\.[^ ]+)$/.test(copy) &&
      !copy.startsWith('https://') &&
      /[a-z]{2}/i.test(copy) &&
      !['DevUP', 'GitHub', 'Figma', 'PDF', 'PNG', 'UTC', 'SHA', 'ID', 'AM', 'WIP'].includes(copy)
    )
      missing.push(
        `${path.relative(root, file)}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}: ${copy}`,
      );
    ts.forEachChild(node, inspect);
  }
  inspect(source);
}
assert.deepEqual(missing, [], 'Static UI copy must use translation helpers');
console.log(
  `i18n passed: three language catalogs, ${Object.keys(uiMessages).length} UI messages, key/placeholder parity, and static UI source coverage.`,
);
