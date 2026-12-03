import { authRoute } from '../auth-routing';

import { sessionKey } from './session-identity';

export { sessionKey, assertCurrentSession, isCurrentSession } from './session-identity';

export class SessionExpired extends Error {}

export function signOut(restoreDestination = false) {
  sessionStorage.removeItem(sessionKey);
  window.location.replace(
    restoreDestination
      ? authRoute('/login', location.pathname + location.search + location.hash)
      : '/login',
  );
}
