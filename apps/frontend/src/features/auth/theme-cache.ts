export type CachedTheme = 'light' | 'dark' | 'system';

export function readDeviceTheme(): CachedTheme {
  try {
    const value = localStorage.getItem('devup.entry-theme');
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

export function cacheDeviceTheme(theme: CachedTheme) {
  try {
    localStorage.setItem('devup.entry-theme', theme);
  } catch {
    /* Storage is optional. */
  }
}

function themeKey(token: string | null) {
  if (!token) return null;
  try {
    // The subject scopes appearance hints to the account. This is not token validation.
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.sub === 'string' && payload.sub
      ? 'devup.account-theme:' + payload.sub
      : null;
  } catch {
    return null;
  }
}

export function readCachedTheme(token: string | null): CachedTheme | undefined {
  try {
    const key = themeKey(token);
    const value = key ? sessionStorage.getItem(key) : null;
    return value === 'light' || value === 'dark' || value === 'system' ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Only store a server-confirmed preference; storage remains an optional startup hint. */
export function cacheConfirmedTheme(token: string | null, theme: unknown) {
  if (theme !== 'light' && theme !== 'dark' && theme !== 'system') return;
  cacheDeviceTheme(theme);
  try {
    const key = themeKey(token);
    if (key) sessionStorage.setItem(key, theme);
  } catch {
    // The profile still controls appearance when browser storage is unavailable.
  }
}
