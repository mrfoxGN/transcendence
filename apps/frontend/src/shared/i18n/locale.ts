export type Language = 'en' | 'fr' | 'es';

export const storageKey = 'devup.language';
export const languageNames = { en: 'English', fr: 'Français', es: 'Español' };
export const locales = { en: 'en-GB', fr: 'fr-FR', es: 'es-ES' };

export function isLanguage(value: unknown): value is Language {
  return value === 'en' || value === 'fr' || value === 'es';
}

function detect(): Language {
  try {
    const value = localStorage.getItem(storageKey);

    if (isLanguage(value)) return value;
  } catch {
    /* Optional browser storage. */
  }

  for (const locale of typeof navigator === 'undefined'
    ? []
    : (navigator.languages ?? [navigator.language])) {
    const code = locale.toLowerCase().split('-')[0];

    if (isLanguage(code)) return code;
  }

  return 'en';
}

let active = detect();
const listeners = new Set<() => void>();

export const getLanguage = () => active;

export const getLocale = () => locales[active];

export function subscribeLanguage(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function changeLanguage(next: Language, persist = true) {
  if (!isLanguage(next)) return;

  active = next;

  if (persist) {
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      /* Switching still works. */
    }
  }

  listeners.forEach((listener) => listener());
}
