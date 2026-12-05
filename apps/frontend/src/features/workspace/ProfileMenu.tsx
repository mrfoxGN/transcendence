import { safeImageUrl } from '../../shared/security/safe-url';
import { ChevronRight, Contrast, LogOut, UserRound } from 'lucide-react';
import { useHoverDisclosure } from '../../shared/controls/useHoverDisclosure';
import { useHoverPopover } from '../../shared/controls/useHoverPopover';
import type { ThemePreference } from '../../shared/design-system/theme';
import { Avatar } from '../../shared/ui/Avatar';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { LanguageSelector } from '../../shared/i18n/LanguageSelector';

type ProfileMenuProps = {
  profileId: string;
  profileName: string;
  profileEmail?: string;
  profileAvatar?: string | null;
  theme: ThemePreference;
  loggingOut: boolean;
  onSettings: () => void;
  onLogout: () => Promise<void>;
  onTheme: (theme: ThemePreference) => Promise<boolean>;
};

/** Owns account-menu interactions; authentication and saving remain with the shell. */
export function ProfileMenu({
  profileId,
  profileName,
  profileEmail,
  profileAvatar,
  theme,
  loggingOut,
  onSettings,
  onLogout,
  onTheme,
}: ProfileMenuProps) {
  const { t } = useLanguage();
  const accountMenu = useHoverPopover();
  const themeMenu = useHoverDisclosure();
  const profileInitials = profileName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  return (
    <>
      <button
        {...accountMenu.triggerProps}
        className="wu-user-button wu-profile-trigger"
        type="button"
        aria-label={t('accountMenu', {
          name: profileAvatar ? profileName : `${profileInitials}, ${profileName}`,
        })}
        popoverTarget="wu-profile-menu"
      >
        {safeImageUrl(profileAvatar) ? (
          <img className="wu-avatar" src={safeImageUrl(profileAvatar)} alt="" />
        ) : (
          <Avatar initials={profileInitials} tone="blue" preview={false} />
        )}
      </button>
      <div
        {...accountMenu.panelProps}
        id="wu-profile-menu"
        popover="auto"
        className="wu-profile-menu"
        aria-label={t('account')}
      >
        <div className="wu-profile-identity">
          {safeImageUrl(profileAvatar) ? (
            <img className="wu-avatar" src={safeImageUrl(profileAvatar)} alt="" />
          ) : (
            <Avatar initials={profileInitials} tone="blue" preview={false} />
          )}
          <div>
            <strong>{profileName}</strong>
            {profileEmail && <span>{profileEmail}</span>}
          </div>
        </div>
        <div className="wu-profile-actions">
          <button type="button" onClick={() => onSettings()}>
            <UserRound size={17} aria-hidden="true" />
            {t('personalSettings')}
          </button>
          <details {...themeMenu.detailsProps} className="wu-profile-theme">
            <summary {...themeMenu.summaryProps}>
              <Contrast size={17} aria-hidden="true" />
              {t('theme')}{' '}
              <ChevronRight className="wu-profile-chevron" size={15} aria-hidden="true" />
            </summary>
            <fieldset className="wu-theme-picker">
              <legend className="wu-visually-hidden">{t('theme')}</legend>
              {(['light', 'dark', 'system'] as const).map((mode) => (
                <label key={mode} className="wu-theme-option" data-selected={theme === mode}>
                  <input
                    type="radio"
                    name="workspace-theme"
                    checked={theme === mode}
                    disabled={!profileId}
                    onChange={() => void onTheme(mode)}
                  />
                  <span className={`wu-theme-preview wu-theme-preview--${mode}`} aria-hidden="true">
                    <i />
                    <b />
                  </span>
                  <span>{t(mode)}</span>
                </label>
              ))}
            </fieldset>
          </details>
        </div>
        <LanguageSelector
          onSelected={() => {
            accountMenu.panelProps.ref.current?.hidePopover();
            accountMenu.triggerProps.ref.current?.focus({ preventScroll: true });
          }}
        />
        <div className="wu-profile-actions wu-profile-footer">
          <button type="button" disabled={loggingOut} onClick={() => void onLogout()}>
            <LogOut size={17} aria-hidden="true" />
            {loggingOut ? t('loggingOut') : t('logout')}
          </button>
        </div>
      </div>
    </>
  );
}
