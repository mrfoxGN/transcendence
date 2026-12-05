import { safeImageUrl } from '../shared/security/safe-url';
import { AlertCircle, Camera, Mail, ShieldCheck, Trash2, User } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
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
  onChangeEmail,
  onEmailEdit,
}: {
  profile: PersonalProfile;
  busy: boolean;
  usernameInput: string;
  onUsernameChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onChangeAvatar: () => void;
  onRemoveAvatar: () => void;
  onVerifyEmail?: () => void;
  onChangeEmail?: (email: string) => Promise<boolean>;
  onEmailEdit?: () => void;
}) {
  const [emailStep, setEmailStep] = useState<'view' | 'edit' | 'confirm'>('view');
  const [nextEmail, setNextEmail] = useState('');
  const emailId = useId();
  const changeEmailButton = useRef<HTMLButtonElement>(null);

  function cancelEmailChange() {
    onEmailEdit?.();
    setEmailStep('view');
    setNextEmail('');
    requestAnimationFrame(() => changeEmailButton.current?.focus());
  }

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
          {safeImageUrl(profile.avatarUrl) ? (
            <img
              className="wu-avatar-large"
              src={safeImageUrl(profile.avatarUrl)}
              alt={profile.username}
            />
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
            {safeImageUrl(profile.avatarUrl) && (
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

        <div className="wu-profile-email-field">
          {emailStep === 'view' ? (
            <div className="wu-readonly-field">
              <span>{i18nText('Email address')}</span>
              <strong>{profile.email}</strong>
              <div className="wu-profile-email-actions">
                {onChangeEmail && (
                  <Button
                    ref={changeEmailButton}
                    type="button"
                    variant="secondary"
                    disabled={busy || !profile.id}
                    onClick={() => {
                      onEmailEdit?.();
                      setNextEmail('');
                      setEmailStep('edit');
                    }}
                  >
                    <Mail size={14} aria-hidden="true" />
                    {i18nText('Change email')}
                  </Button>
                )}
                {!profile.emailVerified && onVerifyEmail && (
                  <Button type="button" disabled={busy} onClick={onVerifyEmail}>
                    <ShieldCheck size={14} aria-hidden="true" />
                    {i18nText('Verify email')}
                  </Button>
                )}
              </div>
            </div>
          ) : emailStep === 'edit' ? (
            <form
              className="wu-profile-email-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (!busy && nextEmail.trim().toLowerCase() !== profile.email.toLowerCase())
                  setEmailStep('confirm');
              }}
            >
              <div className="wu-field-label">
                <label htmlFor={emailId}>{i18nText('New email address')}</label>
                <Input
                  id={emailId}
                  type="email"
                  autoComplete="email"
                  autoFocus
                  required
                  maxLength={320}
                  value={nextEmail}
                  disabled={busy}
                  onChange={(event) => {
                    onEmailEdit?.();
                    setNextEmail(event.currentTarget.value);
                  }}
                />
              </div>
              <div className="wu-profile-email-actions">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={cancelEmailChange}
                >
                  {i18nText('Cancel')}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={
                    busy ||
                    !nextEmail.trim() ||
                    nextEmail.trim().toLowerCase() === profile.email.toLowerCase()
                  }
                >
                  {i18nText('Review change')}
                </Button>
              </div>
            </form>
          ) : (
            <section className="wu-profile-email-confirm" aria-labelledby={emailId + '-confirm'}>
              <h4 id={emailId + '-confirm'}>{i18nText('Confirm email change')}</h4>
              <dl>
                <div>
                  <dt>{i18nText('Current email')}</dt>
                  <dd>{profile.email}</dd>
                </div>
                <div>
                  <dt>{i18nText('New email address')}</dt>
                  <dd>{nextEmail.trim()}</dd>
                </div>
              </dl>
              <p className="wu-field-hint">
                {i18nText('Your login email changes immediately. Verify the new address next.')}
              </p>
              <div className="wu-profile-email-actions">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={cancelEmailChange}
                >
                  {i18nText('Cancel')}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    onEmailEdit?.();
                    setEmailStep('edit');
                  }}
                >
                  {i18nText('Edit')}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  disabled={busy}
                  autoFocus
                  onClick={async () => {
                    if (onChangeEmail && (await onChangeEmail(nextEmail.trim()))) {
                      setEmailStep('view');
                      setNextEmail('');
                    }
                  }}
                >
                  {busy ? i18nText('Saving…') : i18nText('Confirm change')}
                </Button>
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
