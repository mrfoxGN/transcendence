import { authRoute } from '../auth-routing';

import { explicitLogoutKey, sessionKey } from './session-identity';

export { sessionKey, assertCurrentSession, isCurrentSession } from './session-identity';

export class SessionExpired extends Error {}

export function signOut(restoreDestination = false) {
  // Explicit logout starts a fresh workspace choice, even after browser Back.
  if (!restoreDestination) sessionStorage.setItem(explicitLogoutKey, '1');
  sessionStorage.removeItem(sessionKey);
  window.location.replace(
    restoreDestination
      ? authRoute('/login', location.pathname + location.search + location.hash)
      : '/login',
  );
}
