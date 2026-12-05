import { StyledEngineProvider } from '@mui/material/styles';
import { installSessionLifecycle } from './features/auth/session-lifecycle';
import { readDeviceTheme } from './features/auth/theme-cache';
import { ToastProvider } from './shared/notifications/ToastProvider';
import { SkipLink } from './shared/ui/SkipLink';
import '@fontsource-variable/inter';
import '@fontsource-variable/inter/wght-italic';
import { StrictMode } from 'react';
import { LanguageProvider } from './shared/i18n/LanguageProvider';
import { createRoot } from 'react-dom/client';
import { AccountRecovery, FirstRun } from './features/AccountPages';
import { EntryAppearance } from './features/auth/EntryAppearance';
import { AuthPreview, LandingPage } from './features/landing/LandingPage';
import { WorkspaceApp } from './features/WorkspaceApp';
import { WorkspacePicker } from './features/WorkspacePicker';

// Keep the global cascade after feature styles; its order is owned by app.css.
import './app.css';

// The public landing page always uses light appearance; keep the app preference intact.
const preference = window.location.pathname === '/' ? 'light' : readDeviceTheme();
const initialTheme =
  preference === 'system'
    ? matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light'
    : preference;

document.documentElement.dataset.theme = initialTheme;
document.documentElement.style.colorScheme = initialTheme;
document.body.classList.add('devup-design');

const path = window.location.pathname.replace(/\/$/, '');
const authMode = path === '/login' ? 'login' : path === '/register' ? 'register' : null;
const recoveryMode =
  path === '/forgot-password'
    ? 'request'
    : path === '/reset-password'
      ? 'reset'
      : path === '/verify-email'
        ? 'verify'
        : null;

const workspacePath = /^\/workspaces(?:\/([^/]+))?$/.exec(path);

const root = document.getElementById('root')!;

installSessionLifecycle(root);

createRoot(root).render(
  <StrictMode>
    <StyledEngineProvider injectFirst>
      <LanguageProvider>
        <ToastProvider>
          <SkipLink />
          {authMode ||
          recoveryMode ||
          path === '/onboarding' ||
          path === '/onboarding/email' ||
          (workspacePath && !workspacePath[1]) ? (
            <EntryAppearance>
              {authMode ? (
                <AuthPreview mode={authMode} />
              ) : recoveryMode ? (
                <AccountRecovery mode={recoveryMode} />
              ) : path === '/onboarding' || path === '/onboarding/email' ? (
                <FirstRun step={path.endsWith('/email') ? 'email' : 'avatar'} />
              ) : (
                <WorkspacePicker />
              )}
            </EntryAppearance>
          ) : workspacePath?.[1] ? (
            <WorkspaceApp workspaceId={workspacePath[1]} />
          ) : (
            <LandingPage />
          )}
        </ToastProvider>
      </LanguageProvider>
    </StyledEngineProvider>
  </StrictMode>,
);
