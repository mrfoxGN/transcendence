import { AlertCircle, Camera, Mail, ShieldCheck, Trash2, User } from 'lucide-react';
import type { FormEvent } from 'react';
import { i18nText } from '../shared/i18n/ui';
import { Button, Input } from '../shared/ui';
import type { PersonalProfile } from './workspace/pages/PersonalSettings';

/** Profile identity controls shared by workspace Settings and the workspace selector. */
export function ProfileIdentityFields({
  profile,
  busy,
  usernameInput,
  onUsernameChange,
  onSubmit,
  onChangeAvatar,
  onRemoveAvatar,
  onVerifyEmail,
}: {
  profile: PersonalProfile;
  busy: boolean;
  usernameInput: string;
  onUsernameChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onChangeAvatar: () => void;
  onRemoveAvatar: () => void;
  onVerifyEmail?: () => void;
}) {
  const isDirty = usernameInput.trim() !== profile.username && usernameInput.trim().length >= 3;

  return (
    <>
      <div className="wu-settings-header">
        <h2>
          <User size={20} /> {i18nText('Your profile')}{' '}
        </h2>
      </div>

      {/* Profile Hero Card */}
      <div className="wu-profile-hero">
        <div className="wu-avatar-large-wrapper">
          {profile.avatarUrl ? (
            <img className="wu-avatar-large" src={profile.avatarUrl} alt={profile.username} />
          ) : (
            <div className="wu-avatar-large-initials">
              {profile.username.slice(0, 2).toUpperCase()}
            </div>
          )}
        </div>

        <div className="wu-profile-hero-meta">
          <h3 className="wu-profile-hero-name">{profile.username}</h3>
          <div className="wu-profile-hero-email">
            <Mail size={14} />
            <span>{profile.email}</span>
            {profile.emailVerified ? (
              <span className="wu-pill--mint">
                <ShieldCheck size={12} /> {i18nText('Verified')}{' '}
              </span>
            ) : (
              <span className="wu-pill--orange">
                <AlertCircle size={12} /> {i18nText('Unverified')}{' '}
              </span>
            )}
          </div>
          <div className="wu-profile-hero-actions">
            <Button
              variant="primary"
              type="button"
              disabled={busy || !profile.id}
              onClick={() => {
                onChangeAvatar();
              }}
            >
              <Camera size={14} /> {i18nText('Change avatar')}{' '}
            </Button>
            {profile.avatarUrl && (
              <Button
                variant="secondary"
                type="button"
                disabled={busy}
                onClick={() => onRemoveAvatar()}
              >
                <Trash2 size={14} /> {i18nText('Remove avatar')}{' '}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Profile Details Card */}
      <div className="wu-settings-card">
        <div className="wu-settings-card-head">
          <h4 className="wu-settings-card-title">
            <User size={16} /> {i18nText('Identity details')}{' '}
          </h4>
        </div>

        <form onSubmit={onSubmit}>
          <div className="wu-field-label wu-field-group--action">
            <label htmlFor="settings-username">{i18nText('Username')}</label>
            <div className="wu-input-row">
              <Input
                id="settings-username"
                value={usernameInput}
                onChange={(e) => onUsernameChange(e.target.value)}
                placeholder={i18nText('e.g. nourdev')}
                minLength={3}
                maxLength={30}
                required
                disabled={busy || !profile.id}
              />
              <Button type="submit" variant="secondary" disabled={busy || !profile.id || !isDirty}>
                {i18nText('Save username')}{' '}
              </Button>
            </div>
          </div>
        </form>

        <div className="wu-readonly-field">
          <span>{i18nText('Email address')}</span>
          <strong>{profile.email}</strong>
          {!profile.emailVerified && onVerifyEmail && (
            <Button type="button" disabled={busy} onClick={onVerifyEmail}>
              <ShieldCheck size={14} aria-hidden="true" />
              {i18nText('Verify email')}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
