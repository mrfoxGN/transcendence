import { i18nLabel, i18nText } from '../i18n/ui';
import { useLanguage } from '../i18n/LanguageProvider';

export function FilterChips({
  items,
  active,
  onChange,
}: {
  items: string[];
  active: string;
  onChange: (value: string) => void;
}) {
  useLanguage();

  return (
    <div className="wu-chips" role="group" aria-label={i18nText('Filter items')}>
      {items.map((item) => (
        <button
          key={item}
          type="button"
          className={`wu-chip${active === item ? ' is-active' : ''}`}
          aria-pressed={active === item}
          onClick={() => onChange(item)}
        >
          {i18nLabel(item)}
        </button>
      ))}
    </div>
  );
}
