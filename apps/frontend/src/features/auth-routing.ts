import { assertCurrentSession, explicitLogoutKey, sessionKey } from './auth/session-identity';

export function safeWorkspaceDestination(value: string | null) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\'))
    return '/workspaces';

  const target = new URL(value, location.origin);

  return target.origin === location.origin &&
    /^\/workspaces(?:\/[0-9a-f-]{36})?\/?$/i.test(target.pathname)
    ? target.pathname + target.search + target.hash
    : '/workspaces';
}

export function authRoute(path: string, destination: string) {
  return path + '?' + new URLSearchParams({ next: safeWorkspaceDestination(destination) });
}

export function requestedWorkspace() {
  if (sessionStorage.getItem(explicitLogoutKey)) return '/workspaces';

  return safeWorkspaceDestination(new URLSearchParams(location.search).get('next'));
}

/** Validate a return URL against the account signing in, not the previous account. */
export async function resolveWorkspaceDestination(value: string, token: string) {
  // Consume only after authentication succeeds; failed sign-ins keep this intent.
  if (sessionStorage.getItem(explicitLogoutKey)) {
    sessionStorage.removeItem(explicitLogoutKey);
    return '/workspaces';
  }

  const destination = safeWorkspaceDestination(value);
  const workspaceId = new URL(destination, location.origin).pathname.split('/')[2];

  if (!workspaceId) return destination;

  // Login has not installed the new token yet; abandon this result if another session intervenes.
  const previousToken = sessionStorage.getItem(sessionKey);

  try {
    const response = await fetch('/api/workspaces/' + encodeURIComponent(workspaceId), {
      cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token },
    });

    if (sessionStorage.getItem(sessionKey) !== previousToken)
      throw new DOMException('Session changed.', 'AbortError');

    return response.ok ? destination : '/workspaces';
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;

    // The selector can recover from an unavailable server without reopening an old workspace.
    return '/workspaces';
  }
}

/** Preserve machine-readable auth failures for translated feedback and server cooldowns. */
export class AccountRequestError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

export async function accountRequest<T = void>(
  path: string,
  body?: object,
  token?: string | null,
  method: 'POST' | 'PATCH' = 'POST',
): Promise<T> {
  const response = await fetch('/api/auth/' + path, {
    method,
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: 'Bearer ' + token }),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  assertCurrentSession(token);

  if (!response.ok) {
    const result = await response.json().catch(() => null);

    assertCurrentSession(token);

    const header = response.headers.get('Retry-After');
    const headerSeconds =
      header === null
        ? undefined
        : Number.isFinite(Number(header))
          ? Number(header)
          : Math.ceil((Date.parse(header) - Date.now()) / 1000);
    const bodySeconds = result?.retryAfterSeconds;
    const seconds =
      typeof bodySeconds === 'number' && Number.isFinite(bodySeconds) ? bodySeconds : headerSeconds;

    throw new AccountRequestError(
      response.status,
      Array.isArray(result?.message)
        ? result.message.join(' ')
        : typeof result?.message === 'string'
          ? result.message
          : 'Could not complete the request. Try again.',
      typeof result?.code === 'string' ? result.code : undefined,
      typeof seconds === 'number' && Number.isFinite(seconds)
        ? Math.max(0, Math.ceil(seconds))
        : undefined,
    );
  }

  if (response.status === 204) return undefined as T;

  const result = await response.json().catch(() => undefined);

  assertCurrentSession(token);

  return result as T;
}
