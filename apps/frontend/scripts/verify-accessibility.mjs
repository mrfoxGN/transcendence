import { spawn } from 'node:child_process';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const full = process.argv.includes('--full');
const results = [];
let preview;
function command(args, env = {}) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const child = spawn(process.execPath, args, {
      cwd: new URL('../', import.meta.url),
      env: { ...process.env, ...env },
      stdio: 'inherit',
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      results.push({ args, env, exitCode: code, durationMs: Date.now() - started });
      code === 0 ? resolve() : reject(new Error(args.join(' ') + ' failed (' + code + ')'));
    });
  });
}
try {
  await command(['scripts/check-accessibility.mjs']);
  // Build first so scans never silently exercise stale preview output.
  await command(['node_modules/typescript/bin/tsc', '--noEmit']);
  await command(['node_modules/vite/bin/vite.js', 'build']);
  const appUrl = process.env.DEVUP_APP_URL || 'http://127.0.0.1:5194';
  if (!process.env.DEVUP_APP_URL) {
    preview = spawn(
      process.execPath,
      [
        'node_modules/vite/bin/vite.js',
        'preview',
        '--host',
        '127.0.0.1',
        '--port',
        '5194',
        '--strictPort',
      ],
      { cwd: new URL('../', import.meta.url), stdio: 'ignore' },
    );
    let ready = false;
    for (let attempt = 0; attempt < 50; attempt++) {
      try {
        const response = await fetch(appUrl);
        if (response.ok) {
          ready = true;
          break;
        }
      } catch {}
      if (preview.exitCode !== null) throw new Error('Preview server exited before becoming ready');
      await delay(200);
    }
    if (!ready) throw new Error('Preview did not become ready');
  }
  const base = { DEVUP_APP_URL: appUrl, A11Y_STRICT: '1' };
  const matrix = {
    ...base,
    A11Y_LANGUAGES: full ? 'en,fr,es' : 'en',
    A11Y_VISUAL: '1',
    A11Y_SCOPE: full ? 'full' : 'quick',
  };
  for (const [script, env] of [
    ['verify-entry-pages.mjs', { ...matrix, A11Y_ENTRY: '1' }],
    ['verify-migration.mjs', { ...matrix, A11Y_ONLY: '1' }],
    ['verify-migration.mjs', { ...base, A11Y_ONLY: '1', A11Y_SCOPE: 'shared' }],
    ['verify-migration.mjs', { ...base, A11Y_ONLY: '1', A11Y_SCOPE: 'workflow' }],
    ['verify-entry-pages.mjs', { ...base, A11Y_ENTRY: '1', A11Y_MODES: '1' }],
    ['verify-migration.mjs', { ...base, A11Y_ONLY: '1', A11Y_MODES: '1' }],
    ['verify-migration.mjs', { ...base, A11Y_ONLY: '1', A11Y_AT: '1' }],
  ]) {
    await command(['scripts/' + script], env);
    if (env.A11Y_SCOPE && !env.A11Y_MODES && !env.A11Y_AT) {
      const kind = env.A11Y_ENTRY ? 'entry' : 'workspace';
      const summary = JSON.parse(
        await readFile('/tmp/devup-a11y/' + kind + '-summary.json', 'utf8'),
      );
      results.at(-1).scans = summary.scans;
      results.at(-1).violations = summary.violations.length;
    }
  }
} finally {
  preview?.kill();
  await mkdir('/tmp/devup-a11y', { recursive: true });
  await writeFile(
    '/tmp/devup-a11y/regression-summary.json',
    JSON.stringify(
      {
        date: new Date().toISOString(),
        scope: full ? 'full' : 'quick',
        versions: {
          axe: require('axe-core/package.json').version,
          playwright: require('@playwright/test/package.json').version,
        },
        results,
        note: 'Mocked APIs; manual speech, browser zoom, and criteria applicability require separate evidence.',
      },
      null,
      2,
    ),
  );
}
