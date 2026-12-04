import { Globe, Languages } from 'lucide-react';
import { Select } from '../controls/Select';
import { languageNames, useLanguage, type Language } from './LanguageProvider';

export function LanguageSelector({
  hint = false,
  compact = false,
  iconOnly = false,
  onSelected,
}: {
  hint?: boolean;
  compact?: boolean;
  iconOnly?: boolean;
  onSelected?: () => void;
}) {
  const { language, direction, t, setLanguage } = useLanguage();
  const control = (
    <Select
      aria-label={iconOnly ? t('language') + ': ' + languageNames[language] : t('language')}
      className={iconOnly ? 'wu-language-icon' : undefined}
      triggerContent={iconOnly ? <Globe size={20} aria-hidden="true" /> : undefined}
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
  );

  return (
    <div
      className={
        'wu-language-selector' +
        (compact ? ' wu-language-selector--compact' : '') +
        (iconOnly ? ' wu-language-selector--icon' : '')
      }
      dir={direction}
      lang={language}
    >
      {iconOnly ? (
        control
      ) : (
        <label>
          <Languages size={16} aria-hidden="true" />
          <span className="wu-language-caption">{t('language')}</span>
          {control}
        </label>
      )}
      {hint && <p>{t('localLanguage')}</p>}
    </div>
  );
}
