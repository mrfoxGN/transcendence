import { useEffect, type FormEvent } from 'react';
import { useLanguage } from './LanguageProvider';

/** Keep native validation feedback in the selected interface language. */
export function useLocalizedValidation() {
  const { t, language } = useLanguage();

  useEffect(() => {
    document
      .querySelectorAll<HTMLInputElement>('.auth-page input')
      .forEach((input) => input.setCustomValidity(''));
  }, [language]);

  return {
    onInvalidCapture(event: FormEvent<HTMLElement>) {
      const input = event.target;

      if (!(input instanceof HTMLInputElement)) return;

      input.setCustomValidity('');

      const validity = input.validity;

      if (validity.valid) return;

      input.setCustomValidity(
        t(
          validity.valueMissing
            ? 'authRequired'
            : validity.typeMismatch && input.type === 'email'
              ? 'authInvalidEmail'
              : validity.tooShort && input.type === 'password'
                ? 'authPasswordShort'
                : 'authInvalidValue',
        ),
      );
    },
    onInputCapture(event: FormEvent<HTMLElement>) {
      if (event.target instanceof HTMLInputElement) event.target.setCustomValidity('');
    },
  };
}
