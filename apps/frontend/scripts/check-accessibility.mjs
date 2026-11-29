import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
const root = new URL('../', import.meta.url);
const checklist = JSON.parse(await readFile(new URL('scripts/a11y/wcag21-aa.json', root), 'utf8'));
assert.equal(checklist.length, 50, 'Retain all historical WCAG 2.1 A/AA identifiers');
assert.equal(new Set(checklist.map((row) => row.id)).size, 50, 'Criterion IDs must be unique');
for (const row of checklist) {
  assert.ok(['A', 'AA'].includes(row.level));
  assert.ok(
    ['pending', 'partial', 'verified', 'not-applicable', 'obsolete'].includes(row.status),
    row.id + ' status',
  );
  if (row.status !== 'pending') assert.ok(row.evidence.length, row.id + ' needs evidence');
}
async function inspect(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dir);
    if (entry.isDirectory()) {
      await inspect(url);
      continue;
    }
    if (!entry.name.endsWith('.tsx')) continue;
    const source = ts.createSourceFile(
      url.pathname,
      await readFile(url, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    function visit(node) {
      if (ts.isJsxAttribute(node) && node.name.getText(source) === 'tabIndex' && node.initializer) {
        const value = ts.isJsxExpression(node.initializer)
          ? node.initializer.expression?.getText(source)
          : node.initializer.text;
        assert.ok(
          !value || Number.isNaN(Number(value)) || Number(value) <= 0,
          url.pathname + ': positive tabIndex disrupts keyboard order',
        );
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
}
await inspect(new URL('src/', root));
console.log('Accessibility inventory and keyboard-order guard passed.');
