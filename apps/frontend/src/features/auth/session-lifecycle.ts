import { sessionKey } from './session-identity';

/** Browser Back may restore a complete React tree without running mount effects. */
export function installSessionLifecycle(root: HTMLElement) {
  const accountPage =
    /^\/(?:login|register|forgot-password|reset-password|verify-email|onboarding|workspaces)(?:\/|$)/.test(
      location.pathname,
    );

  if (!accountPage) return;

  const initialToken = sessionStorage.getItem(sessionKey);
  let reloading = false;

  const refresh = () => {
    if (reloading) return;

    reloading = true;
    root.hidden = true;
    location.reload();
  };

  const checkSession = () => {
    if (sessionStorage.getItem(sessionKey) !== initialToken) refresh();
  };

  window.addEventListener('pagehide', () => {
    // Hide before the browser snapshots this page, including open account dialogs.
    root.hidden = true;
  });

  window.addEventListener('pageshow', (event) => {
    // Cached pages can contain outdated account data even when the token is unchanged.
    if (event.persisted) refresh();
    else {
      checkSession();

      if (!reloading) root.hidden = false;
    }
  });

  window.addEventListener('focus', checkSession);
  window.addEventListener('popstate', checkSession);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkSession();
  });
}
