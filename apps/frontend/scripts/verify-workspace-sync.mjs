import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

let cleanup;
let now = 10_000;
let focusedEditor = false;
let dialog = false;
let nextId = 0;
const intervals = new Map();
const timeouts = new Map();
class CustomEvent extends Event {
  constructor(type, options) {
    super(type);
    this.detail = options.detail;
  }
}
const window = Object.assign(new EventTarget(), {
  setInterval: (fn) => {
    intervals.set(++nextId, fn);
    return nextId;
  },
  setTimeout: (fn) => {
    timeouts.set(++nextId, fn);
    return nextId;
  },
  clearTimeout: (id) => timeouts.delete(id),
});
const document = Object.assign(new EventTarget(), {
  visibilityState: 'visible',
  querySelector: () => dialog,
  activeElement: { closest: () => focusedEditor },
});
const navigator = { onLine: true };
const exports = {};
const source = ts.transpileModule(
  readFileSync(new URL('../src/features/workspace/workspace-sync.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;
vm.runInNewContext(source, {
  exports,
  window,
  document,
  navigator,
  CustomEvent,
  Date: { now: () => now },
  clearInterval: (id) => intervals.delete(id),
  clearTimeout: window.clearTimeout,
  require: () => ({
    useRef: (current) => ({ current }),
    useEffect: (fn) => {
      cleanup = fn();
    },
  }),
});
let calls = 0;
exports.useWorkspaceSync('workspaces/one/tasks', true, () => calls++);
const tick = () => {
  now += 30_000;
  for (const fn of intervals.values()) fn();
};
const flush = () => {
  now += 2_000;
  const pending = [...timeouts.values()];
  timeouts.clear();
  pending.forEach((fn) => fn());
};
tick();
assert.equal(calls, 1);
document.visibilityState = 'hidden';
tick();
assert.equal(calls, 1);
document.visibilityState = 'visible';
navigator.onLine = false;
tick();
assert.equal(calls, 1);
navigator.onLine = true;
focusedEditor = true;
tick();
assert.equal(calls, 1);
focusedEditor = false;
dialog = true;
tick();
assert.equal(calls, 1);
dialog = false;
window.dispatchEvent(new Event('online'));
flush();
assert.equal(calls, 2);
exports.notifyWorkspaceChange('workspaces/two/tasks');
flush();
assert.equal(calls, 2);
exports.notifyWorkspaceChange('workspaces/one/notes');
exports.notifyWorkspaceChange('workspaces/one/files');
assert.equal(timeouts.size, 1);
flush();
assert.equal(calls, 3);
exports.notifyWorkspaceChange('tasks/task-id');
flush();
assert.equal(calls, 4);
window.dispatchEvent(new Event('focus'));
flush();
assert.equal(calls, 5);
document.dispatchEvent(new Event('visibilitychange'));
flush();
assert.equal(calls, 6);
cleanup();
assert.equal(intervals.size, 0);
window.dispatchEvent(new Event('focus'));
flush();
assert.equal(calls, 6);
console.log(
  'Workspace synchronization: polling, visibility, reconnect, editing protection, scoped writes, debounce, and cleanup passed.',
);
