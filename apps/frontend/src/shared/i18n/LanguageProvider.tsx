import {
  createContext,
  useContext,
  useLayoutEffect,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { dictionaries, type TranslationKey } from './messages';
export type Language = keyof typeof dictionaries;
const storageKey = 'devup.language';
const locales = { en: 'en-GB', fr: 'fr-FR', ar: 'ar' };
export const languageNames = { en: 'English', fr: 'Français', ar: 'العربية' };
export function isLanguage(value: unknown): value is Language {
  return value === 'en' || value === 'fr' || value === 'ar';
}
function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(storageKey);
    if (isLanguage(saved)) return saved;
  } catch {
    /* Browser storage is optional. */
  }
  for (const locale of navigator.languages ?? [navigator.language]) {
    const code = locale.toLowerCase().split('-')[0];
    if (isLanguage(code)) return code;
  }
  return 'en';
}
function useLanguageState() {
  const [language, update] = useState<Language>(initialLanguage);
  useLayoutEffect(() => {
    const translatedShell = /^\/workspaces\/[^/]+/.test(location.pathname);
    document.documentElement.lang = translatedShell ? language : 'en';
    // Only the shell is RTL in this phase; entry pages retain their current layout.
    document.documentElement.dir = language === 'ar' && translatedShell ? 'rtl' : 'ltr';
  }, [language]);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === storageKey && isLanguage(event.newValue)) update(event.newValue);
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  return useMemo(
    () => ({
      language,
      direction: language === 'ar' ? ('rtl' as const) : ('ltr' as const),
      setLanguage(next: Language) {
        if (!isLanguage(next)) return;
        update(next);
        try {
          localStorage.setItem(storageKey, next);
        } catch {
          /* Selection still works for this visit. */
        }
      },
      t(key: TranslationKey, params: Record<string, string | number> = {}) {
        return dictionaries[language][key].replace(/\{(\w+)\}/g, (match, name: string) =>
          String(params[name] ?? match),
        );
      },
      formatNumber(value: number, options?: Intl.NumberFormatOptions) {
        return new Intl.NumberFormat(locales[language], options).format(value);
      },
      formatDate(value: Date, options: Intl.DateTimeFormatOptions) {
        return new Intl.DateTimeFormat(locales[language], options).format(value);
      },
    }),
    [language],
  );
}
type LanguageContext = ReturnType<typeof useLanguageState>;
const Context = createContext<LanguageContext | null>(null);
export function LanguageProvider({ children }: { children: ReactNode }) {
  const value = useLanguageState();
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useLanguage() {
  const context = useContext(Context);
  if (!context) throw new Error('LanguageProvider is required.');
  return context;
}
