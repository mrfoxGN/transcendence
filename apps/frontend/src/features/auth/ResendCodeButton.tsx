import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import './resend-code.css';

export interface ResendCodeButtonProps {
  onResend: () => Promise<void>;
  onError?: (error: unknown) => void;
  autoSend?: boolean;
  cooldownSeconds?: number;
  storageKey?: string;
  disabled?: boolean;
  label?: string;
  resendLabel?: string;
}

export function ResendCodeButton({
  onResend,
  onError,
  autoSend = false,
  cooldownSeconds = 60,
  storageKey,
  disabled = false,
  label = 'authSendCode',
  resendLabel = 'authResend',
}: ResendCodeButtonProps) {
  const { t, message, formatNumber } = useLanguage();
  const [error, setError] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(() => {
    if (!storageKey) return 0;
    try {
      const stored = sessionStorage.getItem(storageKey);
      if (stored) {
        const expiresAt = Number.parseInt(stored, 10);
        const diff = Math.ceil((expiresAt - Date.now()) / 1000);
        return diff > 0 ? diff : 0;
      }
    } catch {
      // ignore storage access error
    }
    return 0;
  });

  const [loading, setLoading] = useState(false);
  const autoAttempted = useRef(false);
  const sending = useRef(false);

  useEffect(() => {
    if (!autoSend || autoAttempted.current) return;
    if (secondsLeft > 0) {
      autoAttempted.current = true;
      return;
    }
    if (disabled) return;
    // Defer so StrictMode's first setup is cancelled instead of sending twice.
    const timer = window.setTimeout(() => {
      autoAttempted.current = true;
      void handleClick();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [autoSend, disabled, secondsLeft]);

  useEffect(() => {
    if (secondsLeft <= 0) return;

    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (storageKey) {
            try {
              sessionStorage.removeItem(storageKey);
            } catch {
              // ignore
            }
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [secondsLeft, storageKey]);

  async function handleClick() {
    if (secondsLeft > 0 || sending.current || disabled) return;

    sending.current = true;

    setLoading(true);
    setError('');
    try {
      await onResend();
      const expiresAt = Date.now() + cooldownSeconds * 1000;
      setSecondsLeft(cooldownSeconds);
      if (storageKey) {
        try {
          sessionStorage.setItem(storageKey, expiresAt.toString());
        } catch {
          // ignore
        }
      }
    } catch (error) {
      if (onError) onError(error);
      else setError('authResendFailed');
    } finally {
      sending.current = false;
      setLoading(false);
    }
  }

  const isCountingDown = secondsLeft > 0;

  return (
    <div className="resend-container">
      {error && (
        <div className="auth-alert auth-alert--error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>{message(error)}</span>
        </div>
      )}
      {isCountingDown ? (
        <span className="resend-countdown" role="timer" aria-live="polite">
          <RefreshCw size={14} className="resend-icon" aria-hidden="true" />
          <span>{t('authResendIn', { count: formatNumber(secondsLeft) })}</span>
        </span>
      ) : (
        <button
          type="button"
          className="button button--secondary button--small resend-button"
          disabled={disabled || loading}
          onClick={() => void handleClick()}
        >
          <RefreshCw
            size={14}
            className={`resend-icon ${loading ? 'resend-icon--spinning' : ''}`}
            aria-hidden="true"
          />
          <span>
            {loading ? t('authSending') : secondsLeft === 0 ? message(resendLabel) : message(label)}
          </span>
        </button>
      )}
    </div>
  );
}
