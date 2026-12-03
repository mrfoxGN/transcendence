import { useEffect, useRef } from 'react';

const changedEvent = 'devup:data-changed';

/** Notify readers only after a successful write; never send credentials through events. */
export function notifyWorkspaceChange(path: string) {
  window.dispatchEvent(new CustomEvent(changedEvent, { detail: path }));
}

export function canRefreshWorkspace() {
  return (
    document.visibilityState !== 'hidden' &&
    navigator.onLine !== false &&
    !document.querySelector('dialog[open], [role="dialog"]') &&
    !document.activeElement?.closest('input, textarea, select, [contenteditable="true"]')
  );
}

/** One subscription per mounted reader. Keeps component state and drafts intact. */
export function useWorkspaceSync(path: string, enabled: boolean, refresh: () => void) {
  const latest = useRef(refresh);

  latest.current = refresh;

  useEffect(() => {
    if (!enabled) return;

    let lastRefresh = 0;
    let pending: number | undefined;

    const run = () => {
      if (!canRefreshWorkspace() || Date.now() - lastRefresh < 1_000) return;

      lastRefresh = Date.now();
      latest.current();
    };

    const schedule = () => {
      window.clearTimeout(pending);
      pending = window.setTimeout(run, 500);
    };

    const changed = (event: Event) => {
      const changedPath = (event as CustomEvent<string>).detail;
      // A task write also affects reports, project counts, activity, and files.
      const workspace = path.match(/^workspaces\/[^/?]+/)?.[0];

      if (
        !workspace ||
        !changedPath.startsWith('workspaces/') ||
        changedPath === workspace ||
        changedPath.startsWith(workspace + '/')
      )
        schedule();
    };

    const timer = window.setInterval(run, 30_000);

    window.addEventListener('focus', schedule);
    window.addEventListener('online', schedule);
    document.addEventListener('visibilitychange', schedule);
    window.addEventListener(changedEvent, changed);

    return () => {
      clearInterval(timer);
      clearTimeout(pending);
      window.removeEventListener('focus', schedule);
      window.removeEventListener('online', schedule);
      document.removeEventListener('visibilitychange', schedule);
      window.removeEventListener(changedEvent, changed);
    };
  }, [path, enabled]);
}
