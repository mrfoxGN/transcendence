import { Languages } from 'lucide-react';
import { Select } from '../controls/Select';
import { languageNames, useLanguage, type Language } from './LanguageProvider';

export function LanguageSelector({
  hint = false,
  compact = false,
  onSelected,
}: {
  hint?: boolean;
  compact?: boolean;
  onSelected?: () => void;
}) {
  const { language, direction, t, setLanguage } = useLanguage();

  return (
    <div
      className={'wu-language-selector' + (compact ? ' wu-language-selector--compact' : '')}
      dir={direction}
      lang={language}
    >
      <label>
        <Languages size={16} aria-hidden="true" />
        <span className="wu-language-caption">{t('language')}</span>
        <Select
          aria-label={t('language')}
          value={language}
          onChange={(event) => {
            setLanguage(event.target.value as Language);
            onSelected?.();
          }}
        >
          {(Object.keys(languageNames) as Language[]).map((code) => (
            <option key={code} value={code} lang={code}>
              {languageNames[code]}
            </option>
          ))}
        </Select>
      </label>
      {hint && <p>{t('localLanguage')}</p>}
    </div>
  );
}
