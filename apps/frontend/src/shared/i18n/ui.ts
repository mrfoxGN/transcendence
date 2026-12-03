import { dictionaries, type TranslationKey } from './messages';
import { getLanguage } from './locale';
import { uiMessages, type UiMessageKey } from './ui-messages';

/** Explicit UI copy lookup; never used to translate user content. */
export function i18nText(key: UiMessageKey, params: Record<string, string | number> = {}) {
  const language = getLanguage();
  const template = language === 'en' ? key : uiMessages[key][language === 'fr' ? 0 : 1];

  return template.replace(/\{(\w+)\}/g, (match, name: string) => String(params[name] ?? match));
}

/** Display only: callers keep the original controlled value for filters, forms and API calls. */
export function i18nLabel(value: string): string;

export function i18nLabel(value: undefined): undefined;

export function i18nLabel(value: string | undefined) {
  if (value === undefined) return undefined;

  const key = value.trim();

  return Object.hasOwn(uiMessages, value)
    ? i18nText(value as UiMessageKey)
    : Object.hasOwn(uiMessages, key)
      ? value.replace(key, i18nText(key as UiMessageKey))
      : value;
}

/** Unstructured server errors get a translated recovery message outside English. */
export function i18nError(value: string): string;

export function i18nError(value: string | undefined): string | undefined;

export function i18nError(value: string | undefined) {
  if (value === undefined) return undefined;

  if (Object.hasOwn(uiMessages, value)) return i18nText(value as UiMessageKey);

  if (value !== undefined && Object.hasOwn(dictionaries.en, value))
    return dictionaries[getLanguage()][value as TranslationKey];

  return getLanguage() === 'en' ? value : i18nText('Something went wrong. Please try again.');
}
