import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';
const forbiddenAttributes = new Set(['dangerouslySetInnerHTML', 'srcDoc']);
const forbiddenElements = new Set(['iframe', 'object', 'embed', 'script']);
async function inspect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
    if (entry.isDirectory()) {
      await inspect(file);
      continue;
    }
    if (!/\.tsx?$/.test(entry.name)) continue;
    const source = ts.createSourceFile(
      file.pathname,
      await readFile(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      entry.name.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    function visit(node) {
      const fail = (reason) => assert.fail(file.pathname + ': ' + reason);
      if (ts.isJsxAttribute(node) && forbiddenAttributes.has(node.name.getText(source)))
        fail('Unsafe HTML attribute');
      if (
        (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
        forbiddenElements.has(node.tagName.getText(source))
      )
        fail('Active HTML embedding needs a reviewed isolated design');
      if (
        (ts.isCallExpression(node) || ts.isNewExpression(node)) &&
        ts.isIdentifier(node.expression) &&
        ['eval', 'Function'].includes(node.expression.text)
      )
        fail('Dynamic code execution');
      if (
        ts.isBinaryExpression(node) &&
        ts.isPropertyAccessExpression(node.left) &&
        ['innerHTML', 'outerHTML'].includes(node.left.name.text)
      )
        fail('Raw HTML assignment');
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        ['insertAdjacentHTML', 'write', 'writeln'].includes(node.expression.name.text)
      )
        fail('Raw HTML insertion');
      if (ts.isJsxOpeningElement(node) && node.tagName.getText(source) === 'a') {
        const href = node.attributes.properties.find(
          (attr) => attr.name?.getText(source) === 'href',
        );
        if (
          href?.initializer &&
          ts.isJsxExpression(href.initializer) &&
          /(?:githubUrl|profileUrl|repositoryUrl|branchUrl\()/.test(
            href.initializer.getText(source),
          )
        )
          fail('API-provided external links must use SafeExternalLink');
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
}
await inspect(new URL('../src/', import.meta.url));
console.log(
  'Frontend security guard passed: no raw HTML/code execution, active document embedding, or unvalidated GitHub anchors.',
);
