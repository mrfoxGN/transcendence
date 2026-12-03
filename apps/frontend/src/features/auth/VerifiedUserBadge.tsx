import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { ShieldAlert, ShieldCheck } from 'lucide-react';

export interface VerifiedUserBadgeProps {
  isVerified: boolean;
  size?: 'small' | 'medium' | 'large';
  showLabel?: boolean;
  onVerifyClick?: () => void;
}

export function VerifiedUserBadge({
  isVerified,
  size = 'medium',
  showLabel = true,
  onVerifyClick,
}: VerifiedUserBadgeProps) {
  const { t } = useLanguage();
  const iconSize = size === 'small' ? 14 : size === 'large' ? 20 : 16;

  if (isVerified) {
    return (
      <span
        className={`verified-badge verified-badge--verified verified-badge--${size}`}
        title={t('authVerifiedAccount')}
      >
        <ShieldCheck size={iconSize} className="verified-badge__icon" aria-hidden="true" />
        {showLabel && <span className="verified-badge__label">{t('authVerified')}</span>}
      </span>
    );
  }

  return (
    <span
      className={`verified-badge verified-badge--unverified verified-badge--${size}`}
      title={t('authUnverifiedAccount')}
    >
      <ShieldAlert size={iconSize} className="verified-badge__icon" aria-hidden="true" />
      {showLabel && <span className="verified-badge__label">{t('authUnverified')}</span>}
      {onVerifyClick && (
        <button type="button" className="verified-badge__action" onClick={onVerifyClick}>
          {t('authVerify')}
        </button>
      )}
    </span>
  );
}
