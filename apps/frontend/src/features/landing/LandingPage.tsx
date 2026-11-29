import { LanguageSelector } from '../../shared/i18n/LanguageSelector';
import { CompactBoardDemo, HeroWorkflow } from './LandingPreviews';
import { i18nText } from '../../shared/i18n/ui';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { ArrowUp, Menu } from 'lucide-react';
import { useEffect, useState, type PointerEvent } from 'react';
import { sessionKey } from '../auth/session';
import { AnimatedHeading } from './AnimatedHeading';
import { LandingDetails } from './LandingDetails';
import { LegalLinks } from './LegalLinks';
import { MagicButton } from './MagicButton';
import { ProductScenes } from './ProductScenes';

function Brand() {
  useLanguage();
  return (
    <a className="brand" href="/" aria-label={i18nText('DevUP home')}>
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
  );
}

function moveHeroGlow(event: PointerEvent<HTMLElement>) {
  if (
    event.pointerType !== 'mouse' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return;
  const hero = event.currentTarget;
  const bounds = hero.getBoundingClientRect();
  hero.style.setProperty(
    '--hero-glow-x',
    `${((event.clientX - bounds.left) / bounds.width - 0.5) * 44}px`,
  );
  hero.style.setProperty(
    '--hero-glow-y',
    `${((event.clientY - bounds.top) / bounds.height - 0.5) * 36}px`,
  );
}

export function LandingPage() {
  useLanguage();
  const [systemReduced, setSystemReduced] = useState(
    () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const paused = systemReduced;
  const [wideNavigation, setWideNavigation] = useState(
    () => matchMedia('(min-width: 901px)').matches,
  );
  useEffect(() => {
    const media = matchMedia('(min-width: 901px)');
    const update = () => setWideNavigation(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setSystemReduced(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const [signedIn, setSignedIn] = useState(() => Boolean(sessionStorage.getItem(sessionKey)));

  useEffect(() => {
    const controller = new AbortController();
    function syncSession() {
      const token = sessionStorage.getItem(sessionKey);
      setSignedIn(Boolean(token));
      if (!token) return;
      void fetch('/api/auth/profile', {
        headers: { Authorization: 'Bearer ' + token },
        signal: controller.signal,
      })
        .then((response) => {
          if (controller.signal.aborted || sessionStorage.getItem(sessionKey) !== token) return;
          if (response.status === 401) {
            sessionStorage.removeItem(sessionKey);
            setSignedIn(false);
          }
        })
        .catch(() => {});
    }

    syncSession();
    window.addEventListener('pageshow', syncSession);
    return () => {
      controller.abort();
      window.removeEventListener('pageshow', syncSession);
    };
  }, []);
  useEffect(() => {
    // The initial fragment may resolve before React renders the landing page.
    const fragment = window.location.hash.slice(1);
    if (fragment) document.getElementById(fragment)?.scrollIntoView({ behavior: 'instant' });
  }, []);
  return (
    <div className="landing" id="top" data-motion={paused ? 'paused' : 'playing'}>
      <header className="landing-navbar">
        <div className="landing-header section-wrap">
          <Brand />
          <details
            open={wideNavigation || undefined}
            className="landing-navigation"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.currentTarget.open = false;
                event.currentTarget.querySelector('summary')?.focus();
              }
            }}
          >
            <summary aria-label={i18nText('Main navigation')}>
              <Menu size={20} aria-hidden="true" />
            </summary>
            <nav
              aria-label={i18nText('Main navigation')}
              onClick={(event) => {
                if (!wideNavigation && (event.target as HTMLElement).closest('a'))
                  event.currentTarget.closest('details')?.removeAttribute('open');
              }}
            >
              <a href="#preview">{i18nText('The board')}</a>
              <a href="#features">{i18nText('Workspace')}</a>
              <a href="#github">{i18nText('GitHub')}</a>
              {!signedIn && (
                <a className="landing-menu-login" href="/login">
                  {i18nText('Log in')}
                </a>
              )}
            </nav>
          </details>
          <div className="navbar-actions">
            {signedIn ? (
              <a className="button button--primary" href="/workspaces">
                {i18nText('Open workspace')}{' '}
              </a>
            ) : (
              <>
                <a className="button button--secondary" href="/login">
                  {i18nText('Log in')}{' '}
                </a>
                <a className="button button--primary" href="/register">
                  {i18nText('Sign up')}{' '}
                </a>
              </>
            )}
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <section
          className="landing-hero"
          aria-labelledby="hero-heading"
          onPointerMove={(event) => {
            if (!paused) moveHeroGlow(event);
          }}
          onPointerLeave={(event) => {
            event.currentTarget.style.removeProperty('--hero-glow-x');
            event.currentTarget.style.removeProperty('--hero-glow-y');
          }}
        >
          <div className="landing-hero-copy section-wrap">
            <AnimatedHeading
              as="h1"
              id="hero-heading"
              lines={['From idea to impact,', 'all in one flow.']}
            />
            <p>
              {i18nText('A clear next step. A connected team. A place for the whole project.')}{' '}
              <br className="desktop-break" />{' '}
              {i18nText('Bring your tasks, conversations, and code together with DevUP.')}{' '}
            </p>
            <div className="hero-actions">
              <MagicButton href={signedIn ? '/workspaces' : '/register'} variant="secondary">
                {signedIn ? i18nText('Open workspace') : i18nText('Create an account')}
              </MagicButton>
            </div>
          </div>
          <HeroWorkflow />
          <div className="hero-footnote">{i18nText('One workspace. Every part of the work.')}</div>
        </section>
        <section id="preview" className="board-showcase" aria-labelledby="board-heading">
          <div className="showcase-heading section-wrap">
            <h2 id="board-heading">
              {i18nText('A unified platform for building, shipping, and collaborating.')}{' '}
            </h2>
          </div>
          <div className="section-wrap">
            <CompactBoardDemo />
          </div>
        </section>

        <ProductScenes />
        <LandingDetails />
      </main>
      <div className="story-closing">
        <section className="closing-copy section-wrap" aria-labelledby="closing-heading">
          <img src="/devup.svg" alt="" width="48" height="48" />
          <h2 id="closing-heading">{i18nText('Your next idea starts here.')}</h2>
          <MagicButton href={signedIn ? '/workspaces' : '/register'} variant="secondary">
            {signedIn ? i18nText('Open workspace') : i18nText('Get started')}
          </MagicButton>
        </section>
        <footer className="site-footer">
          <div className="section-wrap">
            <div className="footer-main">
              <div className="footer-brand">
                <Brand />
                <p>{i18nText('A shared space for work in motion.')}</p>
              </div>
              <nav className="footer-links" aria-label={i18nText('Footer navigation')}>
                <div>
                  <h2>{i18nText('Explore')}</h2>
                  <ul>
                    <li>
                      <a href="#preview">{i18nText('The board')}</a>
                    </li>
                    <li>
                      <a href="#features">{i18nText('Workspace')}</a>
                    </li>
                    <li>
                      <a href="#github">{i18nText('GitHub')}</a>
                    </li>
                  </ul>
                </div>
                <div>
                  <h2>{i18nText('Account')}</h2>
                  <ul>
                    {signedIn ? (
                      <li>
                        <a href="/workspaces">{i18nText('Open workspace')}</a>
                      </li>
                    ) : (
                      <>
                        <li>
                          <a href="/login">{i18nText('Log in')}</a>
                        </li>
                        <li>
                          <a href="/register">{i18nText('Sign up')}</a>
                        </li>
                      </>
                    )}
                  </ul>
                </div>
              </nav>
            </div>
            <LanguageSelector compact />
            <div className="footer-bottom">
              <span>{i18nText('&copy; DevUP')}</span>
              <LegalLinks />
              <a href="#top">
                {i18nText('Back to top')} <ArrowUp size={15} aria-hidden="true" />
              </a>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
