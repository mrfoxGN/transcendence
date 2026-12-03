import { i18nText } from '../i18n/ui';
import { useLanguage } from '../i18n/LanguageProvider';

export function SkipLink() {
  useLanguage();

  return (
    <a
      className="wu-skip-link"
      href="#main"
      onClick={(event) => {
        const main = document.getElementById('main');

        if (main) {
          event.preventDefault();
          main.focus();
          main.scrollIntoView({ block: 'nearest' });
        }
      }}
    >
      {i18nText('Skip to main content')}
    </a>
  );
}
