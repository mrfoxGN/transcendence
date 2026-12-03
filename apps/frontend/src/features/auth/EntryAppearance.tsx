import { isCurrentSession } from './session-identity';
import { ToastViewport } from '../../shared/notifications/ToastViewport';
import { Monitor, Moon, Sun } from 'lucide-react';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { cacheDeviceTheme, useDeviceTheme } from './theme-cache';
import { workspacePickerRequest } from '../workspace/workspace-picker-api';
import { useFeedbackToast } from '../../shared/notifications/ToastProvider';
import { SessionExpired, signOut } from './session';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { LanguageSelector } from '../../shared/i18n/LanguageSelector';

type Theme = 'light' | 'dark' | 'system';

const Context = createContext<{ theme: Theme; setTheme: (theme: Theme) => void; saving: boolean }>({
  theme: 'system',
  setTheme: () => {},
  saving: false,
});

export function EntryAppearance({ children }: { children: ReactNode }) {
  const { language } = useLanguage();
  const { theme, resolvedTheme } = useDeviceTheme();
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState('');

  useFeedbackToast(error);

  const profileId = useRef<string | undefined>(undefined);

  useEffect(() => {
    const token = sessionStorage.getItem('devup.access-token');

    if (!token) return;

    const controller = new AbortController();

    void fetch('/api/auth/profile', {
      cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token },
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((profile) => {
        if (
          !controller.signal.aborted &&
          isCurrentSession(token) &&
          ['light', 'dark', 'system'].includes(profile?.theme)
        ) {
          profileId.current = profile.id;
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, []);

  async function setTheme(next: Theme) {
    if (pending.current) return;

    const token = sessionStorage.getItem('devup.access-token');

    if (!token) {
      cacheDeviceTheme(next);

      return;
    }

    pending.current = true;
    setSaving(true);
    setError('');

    try {
      const id =
        profileId.current ??
        (await workspacePickerRequest<{ id: string }>('auth/profile', token)).id;

      await workspacePickerRequest('users/' + encodeURIComponent(id), token, 'PATCH', {
        theme: next,
      });
      cacheDeviceTheme(next);
    } catch (error) {
      if (error instanceof SessionExpired) signOut(true);
      else setError('Could not save the theme. Try again.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <Context.Provider value={{ theme, setTheme: (next) => void setTheme(next), saving }}>
      <div className="entry-experience" lang={language} dir="ltr" data-theme={resolvedTheme}>
        {children}
        <ToastViewport />
      </div>
    </Context.Provider>
  );
}

export function EntryThemeControl() {
  const { theme, setTheme, saving } = useContext(Context);
  const { t } = useLanguage();

  return (
    <div className="entry-appearance-controls">
      <fieldset className="entry-theme-control">
        <legend className="entry-sr-only">{t('authAppearance')}</legend>
        {(
          [
            { value: 'light', label: t('light'), Icon: Sun },
            { value: 'dark', label: t('dark'), Icon: Moon },
            { value: 'system', label: t('authSystem'), Icon: Monitor },
          ] as const
        ).map(({ value, label, Icon }) => (
          <label key={value} title={label} data-selected={theme === value}>
            <input
              type="radio"
              name="entry-theme"
              disabled={saving}
              value={value}
              checked={theme === value}
              onChange={() => setTheme(value)}
            />
            <Icon size={16} aria-hidden="true" />
            <span className="entry-sr-only">{t('authThemeLabel', { theme: label })}</span>
          </label>
        ))}
      </fieldset>
      <LanguageSelector compact />
    </div>
  );
}
