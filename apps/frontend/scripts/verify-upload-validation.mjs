import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const exports = {};
let requests = 0;
vm.runInNewContext(
  ts.transpileModule(
    readFileSync(
      new URL('../src/features/workspace/upload-workspace-file.ts', import.meta.url),
      'utf8',
    ),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } },
  ).outputText,
  {
    exports,
    Uint8Array,
    TextDecoder,
    DOMException,
    require: () => ({ i18nText: (key) => key }),
    XMLHttpRequest: class {
      constructor() {
        requests++;
      }
    },
  },
);
const { validateWorkspaceUpload, uploadWorkspaceFile, uploadLimit } = exports;
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jhWQAAAAASUVORK5CYII=',
  'base64',
);
for (const [name, type, data] of [
  ['valid.png', 'image/png', png],
  ['generic.png', 'application/octet-stream', png],
  ['valid.pdf', 'application/pdf', '%PDF-1.7\n'],
  ['notes.txt', 'text/plain', 'Notes'],
  ['design.fig', 'application/octet-stream', 'Design'],
  ['archive.zip', 'application/zip', 'Archive'],
])
  await validateWorkspaceUpload(new File([data], name, { type }));
for (const file of [
  new File(['Plain text'], 'fake.png', { type: 'image/png' }),
  new File([png], 'mismatch.pdf', { type: 'image/png' }),
  new File(['Not a PDF'], 'fake.pdf', { type: 'application/pdf' }),
  new File([new Uint8Array(uploadLimit + 1)], 'large.txt', { type: 'text/plain' }),
])
  await assert.rejects(
    uploadWorkspaceFile('files', 'token', file, () => {}, new AbortController().signal),
  );
assert.equal(requests, 0, 'Rejected files never create an upload request');
const controller = new AbortController();
controller.abort();
await assert.rejects(
  uploadWorkspaceFile(
    'files',
    'token',
    new File(['Notes'], 'notes.txt'),
    () => {},
    controller.signal,
  ),
  { name: 'AbortError' },
);
assert.equal(requests, 0, 'Cancellation during validation must not start an upload');
console.log(
  'Upload validation passed: valid image/PDF/text, generic MIME and other formats; fake signatures, type mismatch, size limit, and cancellation before network.',
);
