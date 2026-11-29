import { RouteBoundary } from './shared/RouteBoundary';
import { i18nText } from './shared/i18n/ui';
import { SkipLink } from './shared/ui/SkipLink';
import '@fontsource-variable/inter';
import { StrictMode, Suspense, lazy } from 'react';
import { LanguageProvider, useLanguage } from './shared/i18n/LanguageProvider';
import { createRoot } from 'react-dom/client';
import { EntryAppearance, initialTheme } from './features/auth/EntryAppearance';

// Keep the global cascade after feature styles; its order is owned by app.css.
import './app.css';

const AccountRecovery = lazy(() =>
  import('./features/AccountPages').then((module) => ({ default: module.AccountRecovery })),
);
const FirstRun = lazy(() =>
  import('./features/AccountPages').then((module) => ({ default: module.FirstRun })),
);
const AuthPreview = lazy(() =>
  import('./features/auth/AuthPreview').then((module) => ({ default: module.AuthPreview })),
);
const LandingPage = lazy(() =>
  import('./features/landing/LandingPage').then((module) => ({ default: module.LandingPage })),
);
const WorkspaceApp = lazy(() =>
  import('./features/WorkspaceApp').then((module) => ({ default: module.WorkspaceApp })),
);
const WorkspacePicker = lazy(() =>
  import('./features/WorkspacePicker').then((module) => ({ default: module.WorkspacePicker })),
);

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

function RouteLoading() {
  useLanguage();
  const preference = path === '' ? 'light' : initialTheme();
  const theme =
    preference === 'system'
      ? matchMedia('(prefers-color-scheme:dark)').matches
        ? 'dark'
        : 'light'
      : preference;
  return (
    <main id="main" tabIndex={-1} className="wu-route-loading" data-theme={theme} aria-busy="true">
      <p role="status">{i18nText('Loading…')}</p>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LanguageProvider>
      <SkipLink />
      <RouteBoundary>
        <Suspense fallback={<RouteLoading />}>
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
        </Suspense>
      </RouteBoundary>
    </LanguageProvider>
  </StrictMode>,
);
