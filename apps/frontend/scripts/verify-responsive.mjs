import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
let preview;
function run(args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: new URL('../', import.meta.url),
      stdio: 'inherit',
      env: { ...process.env, ...env },
    });
    child.once('error', reject);
    child.once('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(args.join(' ') + ' failed (' + code + ')')),
    );
  });
}
try {
  await run(['node_modules/typescript/bin/tsc', '--noEmit']);
  await run(['node_modules/vite/bin/vite.js', 'build']);
  const url = process.env.DEVUP_APP_URL || 'http://127.0.0.1:5195';
  if (!process.env.DEVUP_APP_URL) {
    preview = spawn(
      process.execPath,
      [
        'node_modules/vite/bin/vite.js',
        'preview',
        '--host',
        '127.0.0.1',
        '--port',
        '5195',
        '--strictPort',
      ],
      { cwd: new URL('../', import.meta.url), stdio: 'ignore' },
    );
    let ready = false;
    for (let attempt = 0; attempt < 50; attempt++) {
      try {
        if ((await fetch(url)).ok) {
          ready = true;
          break;
        }
      } catch {}
      if (preview.exitCode !== null) throw new Error('Responsive preview exited');
      await delay(200);
    }
    if (!ready) throw new Error('Responsive preview did not become ready');
  }
  await run(['scripts/verify-landing-responsive.mjs'], { DEVUP_APP_URL: url });
  await run(['scripts/verify-migration.mjs'], {
    DEVUP_APP_URL: url,
    RESPONSIVE_ONLY: '1',
    A11Y_ONLY: '1',
  });
} finally {
  preview?.kill();
}
