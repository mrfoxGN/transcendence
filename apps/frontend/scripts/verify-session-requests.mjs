import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
let token = 'account-a';
let signouts = 0;
let release;
const environment = {
  DOMException,
  Headers,
  sessionStorage: { getItem: () => token },
  fetch: () =>
    new Promise((resolve) => {
      release = resolve;
    }),
};
function load(path, dependencies = {}) {
  const exports = {};
  const source = ts.transpileModule(
    readFileSync(new URL('../src/' + path, import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } },
  ).outputText;
  vm.runInNewContext(source, {
    ...environment,
    exports,
    require: (name) => dependencies[name] ?? {},
  });
  return exports;
}
const identity = load('features/auth/session-identity.ts');
const session = { ...identity, signOut: () => signouts++, SessionExpired: class extends Error {} };
const account = load('features/auth-routing.ts', { './auth/session-identity': identity });
const picker = load('features/workspace/workspace-picker-api.ts', { '../auth/session': session });
const workspace = load('features/workspace/workspace-api.ts', { '../auth/session': session });
for (const request of [
  () => account.accountRequest('email-verification/request', undefined, 'account-a'),
  () => picker.workspacePickerRequest('auth/profile', 'account-a'),
  () => workspace.workspaceRequest('workspaces/one', 'account-a'),
]) {
  token = 'account-a';
  const pending = request();
  token = 'account-b';
  release(new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 }));
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(signouts, 0, 'An old 401 must never sign out the replacement account');
}
// Reading a response body may also finish after the account changes.
for (const request of [
  () => account.accountRequest('email-verification/request', undefined, 'account-a'),
  () => picker.workspacePickerRequest('auth/profile', 'account-a'),
]) {
  token = 'account-a';
  const pending = request();
  let finishBody;
  let bodyStarted;
  const reading = new Promise((resolve) => {
    bodyStarted = resolve;
  });
  release({
    ok: true,
    status: 200,
    json: () =>
      new Promise((resolve) => {
        finishBody = resolve;
        bodyStarted();
      }),
  });
  await reading;
  token = 'account-b';
  finishBody({ status: 'already_verified' });
  await assert.rejects(pending, { name: 'AbortError' });
}
console.log(
  'Session request guards passed: stale 401 responses cannot sign out B, and old success bodies cannot mark B verified.',
);
