import type { UiMessageKey } from './ui-messages';
import { i18nText, i18nLabel, i18nError } from './ui';
import {
  createContext,
  useContext,
  useLayoutEffect,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { dictionaries, type TranslationKey } from './messages';

export type { Language } from './locale';
export { languageNames, isLanguage } from './locale';
import {
  changeLanguage,
  getLanguage,
  subscribeLanguage,
  locales,
  storageKey,
  isLanguage,
  type Language,
} from './locale';

function useLanguageState() {
  const language = useSyncExternalStore(subscribeLanguage, getLanguage, () => 'en' as Language);

  useLayoutEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = 'ltr';

    const titles: Record<string, UiMessageKey> = {
      '': 'From idea to impact',
      '/login': 'Sign in',
      '/register': 'Create an account',
      '/forgot-password': 'Reset password',
      '/reset-password': 'Reset password',
      '/verify-email': 'Verify your email',
      '/onboarding': 'Choose your avatar',
      '/onboarding/email': 'Verify your email',
      '/workspaces': 'Choose a workspace',
    };
    const title = titles[location.pathname.replace(/\/$/, '')];

    if (title) document.title = `${i18nText(title)} · DevUP`;
  }, [language]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === storageKey && isLanguage(event.newValue))
        changeLanguage(event.newValue, false);
    };

    window.addEventListener('storage', sync);

    return () => window.removeEventListener('storage', sync);
  }, []);

  return useMemo(
    () => ({
      language,
      direction: 'ltr' as const,
      setLanguage(next: Language) {
        changeLanguage(next);
      },
      t(key: TranslationKey, params: Record<string, string | number> = {}) {
        return dictionaries[language][key].replace(/\{(\w+)\}/g, (match, name: string) =>
          String(params[name] ?? match),
        );
      },
      ui: (key: UiMessageKey, params: Record<string, string | number> = {}) =>
        i18nText(key, params),
      uiLabel: i18nLabel,
      errorText: i18nError,
      message(value: string) {
        return Object.hasOwn(dictionaries.en, value)
          ? dictionaries[language][value as TranslationKey]
          : value;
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

  useEffect(() => {
    const clear = (event: Event) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
        event.target.setCustomValidity('');
    };

    const invalid = (event: Event) => {
      const input = event.target;

      if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)) return;

      input.setCustomValidity('');

      if (input.validity.valid) return;

      input.setCustomValidity(
        value.t(
          input.validity.valueMissing
            ? 'authRequired'
            : input instanceof HTMLInputElement &&
                input.type === 'email' &&
                input.validity.typeMismatch
              ? 'authInvalidEmail'
              : 'authInvalidValue',
        ),
      );
    };

    document.addEventListener('invalid', invalid, true);
    document.addEventListener('input', clear, true);
    document.querySelectorAll('input, textarea').forEach((input) => {
      if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)
        input.setCustomValidity('');
    });

    return () => {
      document.removeEventListener('invalid', invalid, true);
      document.removeEventListener('input', clear, true);
    };
  }, [value]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useLanguage() {
  const context = useContext(Context);

  if (!context) throw new Error('LanguageProvider is required.');

  return context;
}
