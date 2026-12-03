import { useEffect, useState } from 'react';

export type CachedTheme = 'light' | 'dark' | 'system';

let memoryTheme: CachedTheme = 'system';

export function readDeviceTheme(): CachedTheme {
  try {
    const value = localStorage.getItem('devup.device-theme');

    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return memoryTheme;
  }
}

export function cacheDeviceTheme(theme: CachedTheme) {
  memoryTheme = theme;

  try {
    localStorage.setItem('devup.device-theme', theme);
  } catch {
    /* Storage is optional. */
  }

  window.dispatchEvent(new Event('devup:theme'));
}

/** Device appearance is independent of the authenticated account. */
export function useDeviceTheme() {
  const [theme, setTheme] = useState(readDeviceTheme);
  const [dark, setDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');

    const sync = () => {
      setTheme(readDeviceTheme());
      setDark(media.matches);
    };

    window.addEventListener('devup:theme', sync);
    window.addEventListener('storage', sync);
    media.addEventListener('change', sync);
    sync();

    return () => {
      window.removeEventListener('devup:theme', sync);
      window.removeEventListener('storage', sync);
      media.removeEventListener('change', sync);
    };
  }, []);

  const resolvedTheme = theme === 'system' ? (dark ? 'dark' : 'light') : theme;

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  return { theme, resolvedTheme };
}
