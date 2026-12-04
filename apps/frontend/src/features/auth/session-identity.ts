export const sessionKey = 'devup.access-token';
export const explicitLogoutKey = 'devup.explicit-logout';

export function isCurrentSession(token: string | null | undefined) {
  return token === sessionStorage.getItem(sessionKey);
}

/** A response for a signed-out/replaced session must never update the next account. */
export function assertCurrentSession(token: string | null | undefined) {
  if (token && !isCurrentSession(token)) {
    throw new DOMException('Session changed.', 'AbortError');
  }
}
