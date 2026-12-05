import { safeImageUrl } from '../../../shared/security/safe-url';
import { SafeExternalLink } from '../../../shared/security/SafeExternalLink';
import { i18nError, i18nText } from '../../../shared/i18n/ui';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { ArrowRight } from 'lucide-react';
import './github-top-contributors.css';

interface Contributor {
  login: string;
  avatarUrl: string;
  profileUrl: string;
  contributions: number;
}

interface GithubTopContributorsProps {
  contributors?: Contributor[];
  error?: string;
  onRetry: () => void;
  onViewAll: () => void;
}

export function GithubTopContributors({
  contributors,
  error,
  onRetry,
  onViewAll,
}: GithubTopContributorsProps) {
  useLanguage();

  const rankedContributors = [...(contributors ?? [])]
    .sort((a, b) => b.contributions - a.contributions)
    .slice(0, 4);

  const totalContributions = (contributors ?? []).reduce(
    (total, contributor) => total + contributor.contributions,
    0,
  );

  return (
    <section className="wu-github-top-contributors">
      <header className="wu-github-top-contributors__heading">
        <div>
          <h2>{i18nText('Top contributors')}</h2>
          <p>{i18nText('Repository contribution activity')}</p>
        </div>

        <button type="button" className="wu-text-button" onClick={onViewAll}>
          {i18nText('View all')} <ArrowRight size={15} aria-hidden="true" />
        </button>
      </header>

      {error ? (
        <div role="alert" className="wu-github-top-contributors__state">
          <p>
            {i18nText('Could not load contributors:')} {i18nError(error)}
          </p>
          <button type="button" onClick={onRetry}>
            {i18nText('Try again')}{' '}
          </button>
        </div>
      ) : !contributors ? (
        <p role="status" className="wu-github-top-contributors__state">
          {i18nText('Loading contributors…')}{' '}
        </p>
      ) : rankedContributors.length === 0 ? (
        <p className="wu-github-top-contributors__state">{i18nText('No contributors found.')}</p>
      ) : (
        <ol className="wu-github-top-contributors__list">
          {rankedContributors.map((contributor) => {
            const percentage =
              totalContributions > 0
                ? Math.round((contributor.contributions / totalContributions) * 100)
                : 0;

            return (
              <li key={contributor.login} className="wu-github-top-contributors__item">
                <SafeExternalLink
                  href={contributor.profileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={i18nText('View {v0} on GitHub', { v0: contributor.login })}
                >
                  <img
                    src={safeImageUrl(contributor.avatarUrl)}
                    alt=""
                    width={40}
                    height={40}
                    loading="lazy"
                  />
                </SafeExternalLink>

                <div className="wu-github-top-contributors__details">
                  <SafeExternalLink
                    href={contributor.profileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="wu-github-top-contributors__name"
                  >
                    {contributor.login}
                  </SafeExternalLink>

                  <span className="wu-github-top-contributors__commits">
                    {contributor.contributions} {i18nText('contributions')}{' '}
                  </span>

                  <div
                    className="wu-github-top-contributors__track"
                    role="meter"
                    aria-label={i18nText("{v0}'s share of reported contributions", {
                      v0: contributor.login,
                    })}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={percentage}
                  >
                    <span style={{ width: `${percentage}%` }} />
                  </div>
                </div>

                <strong className="wu-github-top-contributors__percentage">{percentage}%</strong>
              </li>
            );
          })}
        </ol>
      )}

      <p className="wu-github-top-contributors__note">
        {i18nText('Based on contributions reported by GitHub.')}
      </p>
    </section>
  );
}
