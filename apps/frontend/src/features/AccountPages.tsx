import { i18nText } from '../shared/i18n/ui';
import { useLocalizedValidation } from '../shared/i18n/useLocalizedValidation';
import { useLanguage } from '../shared/i18n/LanguageProvider';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import './account-onboarding.css';
import { AccountRequestError, accountRequest, authRoute, requestedWorkspace } from './auth-routing';
import { EntryThemeControl } from './auth/EntryAppearance';
import { OtpCodeInput } from './auth/OtpCodeInput';
import { ResendCodeButton } from './auth/ResendCodeButton';
import { isCurrentSession, sessionKey } from './auth/session';
import { VerifiedUserBadge } from './auth/VerifiedUserBadge';
import { AvatarPicker, type AvatarSelection } from './AvatarPicker';
import './landing/auth.css';

export interface AccountShellProps {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onboarding?: boolean;
  backHref?: string;
  verification?: boolean;
}

export function AccountShell({
  title,
  subtitle,
  children,
  onboarding = false,
  backHref,
  verification = false,
}: AccountShellProps) {
  const { t, language } = useLanguage();
  const validation = useLocalizedValidation();

  return (
    <main
      id="main"
      tabIndex={-1}
      {...validation}
      lang={language}
      className={
        (onboarding ? 'auth-page account-onboarding' : 'auth-page') +
        (verification ? ' account-verification' : '')
      }
    >
      <header className="auth-header">
        <a href="/" className="brand" aria-label={t('brandHome')}>
          <svg width="34" height="34" viewBox="0 0 48 48" aria-hidden="true">
            <rect width="48" height="48" rx="13" fill="#245bc9" />
            <path
              d="m11 21 13-10 13 10M11 33l13-10 13 10"
              fill="none"
              stroke="#fff"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>{i18nText('DevUP')}</span>
        </a>
        <div className="entry-header-actions">
          <EntryThemeControl />
          {backHref ? (
            <a href={backHref} className="auth-header-action" aria-label={t('authBackLabel')}>
              <ArrowLeft size={18} aria-hidden="true" />
              <span>{t('authBackLabel')}</span>
            </a>
          ) : (
            <a href="/" className="auth-close" aria-label={t('authBackHomeShort')}>
              <ArrowLeft size={18} aria-hidden="true" />
            </a>
          )}
        </div>
      </header>

      <section className="auth-shell" aria-labelledby="account-title">
        {!verification && (
          <div className="auth-header-copy">
            <h1 id="account-title">{title}</h1>
            {subtitle && <p className="auth-description">{subtitle}</p>}
          </div>
        )}
        <div className="auth-panel">
          {verification && (
            <>
              <EmailArtwork />
              <div className="auth-header-copy">
                <h1 id="account-title">{title}</h1>
              </div>
            </>
          )}
          {children}
        </div>
      </section>
    </main>
  );
}

function EmailArtwork() {
  useLanguage();

  return (
    <div className="account-email-artwork" aria-hidden="true">
      <span />
    </div>
  );
}

export interface EmailVerificationFormProps {
  token: string;
  onVerified: () => void;
  email?: string;
  autoSend?: boolean;
  emailChange?: boolean;
  onBack?: () => void;
}

export function EmailVerificationForm({
  token,
  onVerified,
  email,
  autoSend = false,
  emailChange = false,
  onBack,
}: EmailVerificationFormProps) {
  const { message, t } = useLanguage();
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  function reportSendError(error: unknown) {
    setStatusMessage('');

    if (error instanceof AccountRequestError && error.code === 'VERIFICATION_COOLDOWN') {
      setErrorMessage('');
      setStatusMessage('authVerificationCooldown');
    } else {
      setErrorMessage('authVerificationSendFailed');
    }
  }

  async function sendVerificationCode() {
    if (pending) return { retryAfterSeconds: 0 };

    setPending(true);
    setErrorMessage('');
    setStatusMessage('');

    try {
      const result = await accountRequest<
        { status: 'sent'; retryAfterSeconds: number } | { status: 'already_verified' }
      >('email-verification/request', undefined, token);

      if (result?.status === 'already_verified') {
        onVerified();

        return { retryAfterSeconds: 0 };
      }

      if (
        result?.status !== 'sent' ||
        !Number.isFinite(result.retryAfterSeconds) ||
        result.retryAfterSeconds < 0
      )
        throw new Error('Unexpected verification response');

      setStatusMessage('authVerificationSent');

      return { retryAfterSeconds: result.retryAfterSeconds };
    } finally {
      setPending(false);
    }
  }

  async function handleConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pending) return;

    const trimmedCode = code.trim();

    if (trimmedCode.length !== 6 || !/^\d{6}$/.test(trimmedCode)) {
      setErrorMessage('authFullCode');

      return;
    }

    setPending(true);
    setErrorMessage('');
    setStatusMessage('');

    try {
      await accountRequest('email-verification/confirm', { code: trimmedCode }, token);
      onVerified();
    } catch (err) {
      setErrorMessage(
        err instanceof AccountRequestError && err.status === 429
          ? 'authTooMany'
          : 'authVerificationInvalid',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="auth-form verification-form" onSubmit={handleConfirm}>
      {email && (
        <div className="auth-target-info">
          <Mail size={16} className="auth-target-icon" aria-hidden="true" />
          <span>{emailChange ? email : t('authConfirmEmail', { email })}</span>
        </div>
      )}

      {statusMessage && !errorMessage && (
        <div className="auth-alert auth-alert--info" role="status">
          <Check size={16} aria-hidden="true" />
          <span>{message(statusMessage)}</span>
        </div>
      )}

      {errorMessage && (
        <div className="auth-alert auth-alert--error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{message(errorMessage)}</span>
        </div>
      )}

      <div className="auth-field">
        <label htmlFor="verify-code">{t('authVerificationCodeLabel')}</label>
        <OtpCodeInput
          id="verify-code"
          value={code}
          onChange={(val) => {
            setCode(val);

            if (errorMessage) setErrorMessage('');
          }}
          onComplete={() => {
            // Can auto-submit when all 6 digits entered
          }}
          disabled={pending}
          hasError={Boolean(errorMessage)}
          autoFocus
        />
      </div>

      <div className="auth-actions-row">
        <ResendCodeButton
          key={email ?? 'verification'}
          onResend={sendVerificationCode}
          onError={reportSendError}
          autoSend={autoSend && !!email}
          storageKey={'devup.email-verification.cooldown:' + encodeURIComponent(email ?? 'current')}
          disabled={pending}
          label={t('authSendVerification')}
          resendLabel={t('authResend')}
        />
      </div>

      <button
        className="button button--primary auth-submit"
        type="submit"
        disabled={pending || code.length !== 6}
      >
        {pending ? (
          <span className="auth-loading-state">
            <span className="auth-spinner" aria-hidden="true" />
            <span>{t('authVerifying')}</span>
          </span>
        ) : (
          <span>{emailChange ? i18nText('Confirm email address') : t('authVerifyEmail')}</span>
        )}
      </button>
      {onBack && (
        <button
          className="button button--secondary verification-back"
          type="button"
          onClick={onBack}
        >
          {i18nText('Back to profile')}
        </button>
      )}
    </form>
  );
}

export function AccountRecovery({ mode }: { mode: 'request' | 'reset' | 'verify' }) {
  const { t, message, language } = useLanguage();
  const destination = requestedWorkspace();
  const token = sessionStorage.getItem(sessionKey);
  // Reset password states
  const [resetStep, setResetStep] = useState(mode === 'reset');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  // Status & error states
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [complete, setComplete] = useState(false);
  // Verify email profile state (for mode === 'verify')
  const [userProfile, setUserProfile] = useState<{
    id: string;
    username: string;
    email: string;
    emailVerified?: boolean;
  } | null>(null);
  const [profileLoading, setProfileLoading] = useState(mode === 'verify' && Boolean(token));

  useEffect(() => {
    if (mode !== 'verify' || !token) return;

    setUserProfile(null);
    setProfileLoading(true);

    const controller = new AbortController();

    fetch('/api/auth/profile', {
      cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token },
      signal: controller.signal,
    })
      .then(async (res) => {
        if (res.ok) {
          const profile = await res.json();

          if (!controller.signal.aborted && isCurrentSession(token)) setUserProfile(profile);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted && isCurrentSession(token)) setProfileLoading(false);
      });

    return () => controller.abort();
  }, [mode, token]);

  const isPasswordValid = newPassword.length >= 8;
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;

  async function handleSendResetCode() {
    if (!email.trim() || pending) return;

    setPending(true);
    setErrorMessage('');

    try {
      await accountRequest('password-reset/request', { email: email.trim() });
      setResetStep(true);
    } catch (err) {
      setErrorMessage(
        language === 'en' && err instanceof Error ? err.message : 'authResetSendFailed',
      );
      throw err;
    } finally {
      setPending(false);
    }
  }

  async function handleConfirmReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pending) return;

    if (!code.trim() || code.trim().length !== 6) {
      setErrorMessage('authRecoveryCodeRequired');

      return;
    }

    if (!isPasswordValid) {
      setErrorMessage('authPasswordShortLong');

      return;
    }

    if (!passwordsMatch) {
      setErrorMessage('authPasswordMismatchHint');

      return;
    }

    setPending(true);
    setErrorMessage('');

    try {
      await accountRequest('password-reset/confirm', {
        email: email.trim(),
        code: code.trim(),
        newPassword,
      });
      sessionStorage.removeItem(sessionKey);
      setComplete(true);
    } catch (err) {
      setErrorMessage(language === 'en' && err instanceof Error ? err.message : 'authResetInvalid');
    } finally {
      setPending(false);
    }
  }

  // Determine Title & Subtitle based on mode and step
  let title = t('authResetTitle');
  let subtitle = t('authResetDescription');

  if (mode === 'verify') {
    title = userProfile?.emailVerified ? t('authEmailVerified') : t('authVerifyEmailTitle');
    subtitle = userProfile?.emailVerified ? t('authEmailActive') : t('authVerifyDescription');
  } else if (resetStep && !complete) {
    title = t('authNewPasswordTitle');
    subtitle = t('authNewPasswordDescription');
  } else if (complete) {
    title = t('authResetComplete');
    subtitle = t('authPasswordUpdatedDescription');
  }

  return (
    <AccountShell
      title={title}
      subtitle={subtitle}
      onboarding={mode === 'verify'}
      verification={mode === 'verify'}
      backHref={authRoute('/login', destination)}
    >
      {/* Mode: Verify Email */}
      {mode === 'verify' && (
        <>
          {profileLoading ? (
            <div className="auth-loading-state">
              <span className="auth-spinner" aria-hidden="true" />
              <span>{t('authLoadingAccount')}</span>
            </div>
          ) : userProfile?.emailVerified ? (
            <div className="auth-success-card" role="status">
              <div className="auth-success-icon" aria-hidden="true">
                <ShieldCheck size={32} />
              </div>
              <VerifiedUserBadge isVerified size="large" />
              <h2>{t('authEmailVerifiedSuccess')}</h2>
              <p>{t('authAllWorkspacesReady')}</p>
              <a className="button button--primary auth-submit" href={destination}>
                {t('authOpenWorkspaces')}
                <ArrowRight size={16} aria-hidden="true" />
              </a>
            </div>
          ) : token ? (
            <div className="auth-verify-wrap">
              <EmailVerificationForm
                token={token}
                autoSend
                email={userProfile?.email}
                onVerified={() => {
                  if (isCurrentSession(token))
                    setUserProfile((current) =>
                      current ? { ...current, emailVerified: true } : current,
                    );
                }}
              />
              <div className="auth-skip-row">
                <a className="auth-text-link" href={destination}>
                  {t('authSkipVerification')}
                </a>
              </div>
            </div>
          ) : (
            <div className="auth-notice-card">
              <p>{t('authSignInToVerifyDescription')}</p>
              <a
                className="button button--primary auth-submit"
                href={authRoute('/login', destination) + '&onboarding=1'}
              >
                {t('authSignInToVerify')}
                <ArrowRight size={16} aria-hidden="true" />
              </a>
            </div>
          )}
        </>
      )}

      {/* Mode: Password Recovery (Request / Reset) */}
      {mode !== 'verify' && (
        <>
          {complete ? (
            <div className="auth-success-card" role="status">
              <div className="auth-success-icon" aria-hidden="true">
                <Check size={32} />
              </div>
              <h2>{t('authPasswordUpdated')}</h2>
              <p>{t('authResetCompleteDescription')}</p>
              <a
                className="button button--primary auth-submit"
                href={authRoute('/login', destination) + '&resetSuccess=1'}
              >
                {t('authSignInNewPassword')}
                <ArrowRight size={16} aria-hidden="true" />
              </a>
            </div>
          ) : !resetStep ? (
            /* Step 1: Request Code */
            <form
              className="auth-form"
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendResetCode();
              }}
            >
              {errorMessage && (
                <div className="auth-alert auth-alert--error" role="alert">
                  <AlertCircle size={16} aria-hidden="true" />
                  <span>{message(errorMessage)}</span>
                </div>
              )}

              <div className="auth-field">
                <label htmlFor="reset-email">{t('authAccountEmail')}</label>
                <div className="auth-input-wrap">
                  <Mail size={18} className="auth-input-icon" aria-hidden="true" />
                  <input
                    id="reset-email"
                    type="email"
                    name="email"
                    autoComplete="email"
                    placeholder="name@company.com"
                    maxLength={320}
                    required
                    disabled={pending}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoFocus
                  />
                </div>
              </div>

              <button
                className="button button--primary auth-submit"
                type="submit"
                disabled={pending || !email.trim()}
              >
                {pending ? (
                  <span className="auth-loading-state">
                    <span className="auth-spinner" aria-hidden="true" />
                    <span>{t('authSending')}</span>
                  </span>
                ) : (
                  <span>{t('authSendReset')}</span>
                )}
              </button>
            </form>
          ) : (
            /* Step 2: Confirm Reset with 6-digit Code & New Password */
            <form className="auth-form verification-form" onSubmit={handleConfirmReset} noValidate>
              <div className="auth-target-info">
                <Mail size={16} className="auth-target-icon" aria-hidden="true" />
                <span>{t('authCodeSent', { email })}</span>
                <button
                  type="button"
                  className="auth-edit-link"
                  onClick={() => {
                    setResetStep(false);
                    setErrorMessage('');
                  }}
                >
                  {t('authChange')}
                </button>
              </div>

              {errorMessage && (
                <div className="auth-alert auth-alert--error" role="alert">
                  <AlertCircle size={16} aria-hidden="true" />
                  <span>{message(errorMessage)}</span>
                </div>
              )}

              <div className="auth-field">
                <label htmlFor="reset-code">{t('authRecoveryCode')}</label>
                <OtpCodeInput
                  id="reset-code"
                  value={code}
                  onChange={(val) => {
                    setCode(val);

                    if (errorMessage) setErrorMessage('');
                  }}
                  disabled={pending}
                  hasError={Boolean(errorMessage)}
                  autoFocus
                />
              </div>

              <div className="auth-actions-row">
                <ResendCodeButton
                  onResend={handleSendResetCode}
                  onError={(error) =>
                    setErrorMessage(
                      language === 'en' && error instanceof Error
                        ? error.message
                        : 'authResetSendFailed',
                    )
                  }
                  storageKey="devup_reset_password_cooldown"
                  disabled={pending}
                  resendLabel={t('authResend')}
                />
              </div>

              <div className="auth-field">
                <label htmlFor="new-password">{t('authNewPassword')}</label>
                <div className="auth-input-wrap">
                  <Lock size={18} className="auth-input-icon" aria-hidden="true" />
                  <input
                    id="new-password"
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete="new-password"
                    placeholder={t('authPasswordHint')}
                    minLength={8}
                    required
                    disabled={pending}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="auth-password-toggle"
                    aria-label={showPassword ? t('authHidePassword') : t('authShowPassword')}
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? (
                      <EyeOff size={18} aria-hidden="true" />
                    ) : (
                      <Eye size={18} aria-hidden="true" />
                    )}
                  </button>
                </div>
                <div className="auth-password-requirements">
                  <span
                    className={`requirement-pill ${isPasswordValid ? 'requirement-pill--valid' : ''}`}
                  >
                    <Check size={12} aria-hidden="true" />
                    {t('authPasswordHint')}
                  </span>
                </div>
              </div>

              <div className="auth-field">
                <label htmlFor="confirm-password">{t('authConfirmPassword')}</label>
                <div className="auth-input-wrap">
                  <Lock size={18} className="auth-input-icon" aria-hidden="true" />
                  <input
                    id="confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    name="confirm"
                    autoComplete="new-password"
                    placeholder={t('authConfirmPasswordPlaceholder')}
                    minLength={8}
                    required
                    disabled={pending}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
                {confirmPassword && (
                  <div className="auth-password-requirements">
                    <span
                      className={`requirement-pill ${passwordsMatch ? 'requirement-pill--valid' : 'requirement-pill--invalid'}`}
                    >
                      <Check size={12} aria-hidden="true" />
                      {passwordsMatch ? t('authPasswordsMatch') : t('authPasswordsMismatch')}
                    </span>
                  </div>
                )}
              </div>

              <button
                className="button button--primary auth-submit"
                type="submit"
                disabled={pending || code.length !== 6 || !isPasswordValid || !passwordsMatch}
              >
                {pending ? (
                  <span className="auth-loading-state">
                    <span className="auth-spinner" aria-hidden="true" />
                    <span>{t('authUpdatingPassword')}</span>
                  </span>
                ) : (
                  <span>{t('authUpdatePassword')}</span>
                )}
              </button>
            </form>
          )}

          {!complete && (
            <p className="auth-switch">
              <a href={authRoute('/login', destination)} className="auth-link">
                {t('authBackSignIn')}
              </a>
            </p>
          )}
        </>
      )}
    </AccountShell>
  );
}

export function FirstRun({ step }: { step: 'avatar' | 'email' }) {
  const { t, message, language } = useLanguage();
  const token = sessionStorage.getItem(sessionKey);
  const destination = requestedWorkspace();
  const [profile, setProfile] = useState<{
    id: string;
    username: string;
    email: string;
    emailVerified?: boolean;
  }>();
  const [loadError, setLoadError] = useState('');
  const [avatarError, setAvatarError] = useState('');
  const [saving, setSaving] = useState(false);
  const emailStep = step === 'email';
  const emailPath = authRoute('/onboarding/email', destination);

  useEffect(() => {
    if (!token) {
      location.replace(authRoute('/login', destination) + '&onboarding=1');

      return;
    }

    const controller = new AbortController();

    void fetch('/api/auth/profile', {
      cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!isCurrentSession(token)) return;

        if (response.status === 401) {
          sessionStorage.removeItem(sessionKey);
          location.replace(authRoute('/login', destination) + '&onboarding=1');

          return;
        }

        if (!response.ok) throw new Error('authProfileLoadFailed');

        const result = await response.json();

        if (!controller.signal.aborted && isCurrentSession(token)) setProfile(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError('authProfileRefresh');
      });

    return () => controller.abort();
  }, [token, destination]);

  function nextAfterAvatar() {
    location.replace(profile?.emailVerified ? destination : emailPath);
  }

  async function saveAvatar(avatar: AvatarSelection) {
    if (!profile || !token || saving) return;

    setSaving(true);
    setAvatarError('');

    try {
      const response = await fetch('/api/users/' + encodeURIComponent(profile.id), {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(avatar),
      });

      if (!response.ok) {
        const result = await response.json().catch(() => null);

        throw new Error(
          Array.isArray(result?.message)
            ? result.message.join(' ')
            : (result?.message ?? t('authAvatarSaveRetry')),
        );
      }

      nextAfterAvatar();
    } catch (error) {
      setAvatarError(
        language === 'en' && error instanceof Error ? error.message : 'authAvatarSaveFailed',
      );
    } finally {
      setSaving(false);
    }
  }

  const title = emailStep
    ? profile?.emailVerified
      ? t('authEmailVerified')
      : t('authVerifyEmailTitle')
    : t('authChooseAvatar');
  const subtitle = emailStep
    ? profile?.emailVerified
      ? t('authAccountEmailReady')
      : t('authVerifyUpdates')
    : t('authAvatarDescription');

  return (
    <AccountShell title={title} subtitle={subtitle} onboarding verification={emailStep}>
      {loadError && (
        <div className="auth-alert auth-alert--error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{message(loadError)}</span>
        </div>
      )}

      {!profile && !loadError && (
        <div className="auth-loading-state">
          <span className="auth-spinner" aria-hidden="true" />
          <span>{t('authLoadingProfile')}</span>
        </div>
      )}

      {profile &&
        (emailStep ? (
          <div className="account-email-step">
            {profile.emailVerified && (
              <div className="account-user-verified-header">
                <VerifiedUserBadge isVerified={Boolean(profile.emailVerified)} size="medium" />
                <p>
                  {profile.emailVerified ? (
                    t('authEmailConfirmed')
                  ) : (
                    <>{t('authConfirmEmail', { email: profile.email })}</>
                  )}
                </p>
              </div>
            )}

            {!profile.emailVerified && token && (
              <EmailVerificationForm
                token={token}
                autoSend
                email={profile.email}
                onVerified={() => {
                  if (isCurrentSession(token)) setProfile({ ...profile, emailVerified: true });
                }}
              />
            )}

            <a
              className={profile.emailVerified ? 'button button--primary' : 'auth-text-link'}
              href={destination}
            >
              {profile.emailVerified ? t('authContinueDevup') : t('authVerifyLater')}
            </a>
          </div>
        ) : (
          <AvatarPicker
            showPreview
            saving={saving}
            error={message(avatarError)}
            onSave={(avatar) => void saveAvatar(avatar)}
            onSkip={nextAfterAvatar}
          />
        ))}
    </AccountShell>
  );
}
