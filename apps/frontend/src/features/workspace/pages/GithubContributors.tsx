import { safeImageUrl } from '../../../shared/security/safe-url';
import { SafeExternalLink } from '../../../shared/security/SafeExternalLink';
import { i18nText } from '../../../shared/i18n/ui';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { ArrowUpRight, GitCommitHorizontal, Users } from 'lucide-react';
import './github-contributors.css';

interface Contributor {
  login: string;
  avatarUrl: string;
  profileUrl: string;
  contributions: number;
  isOwner: boolean;
}

interface GithubContributorsProps {
  contributors: Contributor[];
}

export function GithubContributors({ contributors }: GithubContributorsProps) {
  useLanguage();

  const sorted = [...contributors].sort((a, b) => b.contributions - a.contributions);

  const total = sorted.reduce((sum, contributor) => sum + contributor.contributions, 0);

  return (
    <section className="wu-gcontributors">
      <header className="wu-gcontributors__header">
        <div className="wu-gcontributors__heading">
          <span className="wu-gcontributors__heading-icon">
            <Users size={25} aria-hidden="true" />
          </span>

          <div>
            <h2>{i18nText('Contributors')}</h2>
            <p>{i18nText('People who have contributed to this repository.')}</p>
          </div>
        </div>

        <div className="wu-gcontributors__summary">
          <div className="wu-gcontributors__stat">
            <Users size={21} aria-hidden="true" />
            <div>
              <strong>{contributors.length}</strong>
              <span>{i18nText('Contributors')}</span>
            </div>
          </div>

          <div className="wu-gcontributors__stat">
            <GitCommitHorizontal size={21} aria-hidden="true" />
            <div>
              <strong>{total}</strong>
              <span>{i18nText('Attributed commits')}</span>
            </div>
          </div>
        </div>
      </header>

      {sorted.length === 0 ? (
        <p className="wu-gcontributors__empty">{i18nText('No contributors found.')}</p>
      ) : (
        <div className="wu-gcontributors__list">
          {sorted.map((contributor) => {
            const percentage = total > 0 ? (contributor.contributions / total) * 100 : 0;

            return (
              <article className="wu-gcontributors__row" key={contributor.login}>
                <div className="wu-gcontributors__identity">
                  <SafeExternalLink
                    className="wu-gcontributors__avatar-link"
                    href={contributor.profileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={i18nText('View {v0} on GitHub', { v0: contributor.login })}
                  >
                    <img
                      src={safeImageUrl(contributor.avatarUrl)}
                      alt=""
                      width={58}
                      height={58}
                      loading="lazy"
                    />
                  </SafeExternalLink>

                  <div className="wu-gcontributors__person">
                    <div className="wu-gcontributors__name">
                      <SafeExternalLink
                        href={contributor.profileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {contributor.login}
                        <ArrowUpRight size={14} aria-hidden="true" />
                      </SafeExternalLink>

                      {contributor.isOwner && (
                        <span className="wu-gcontributors__owner">{i18nText('Owner')}</span>
                      )}
                    </div>

                    <span className="wu-gcontributors__count">
                      <GitCommitHorizontal size={15} aria-hidden="true" />
                      {contributor.contributions} {i18nText('attributed')}{' '}
                      {contributor.contributions === 1 ? i18nText(' commit') : i18nText(' commits')}
                    </span>
                  </div>
                </div>

                <div className="wu-gcontributors__activity">
                  <div className="wu-gcontributors__percentage">
                    <strong>{Math.round(percentage)}%</strong>
                    <span>{i18nText('of attributed commits')}</span>
                  </div>

                  <div
                    className="wu-gcontributors__track"
                    role="progressbar"
                    aria-label={i18nText("{v0}'s share of attributed commits", {
                      v0: contributor.login,
                    })}
                    aria-valuenow={percentage}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div className="wu-gcontributors__fill" style={{ width: `${percentage}%` }} />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <p className="wu-gcontributors__note">
        {i18nText(
          "Percentages represent each contributor's share of commits attributed by GitHub. They do not measure productivity or code quality.",
        )}{' '}
      </p>
    </section>
  );
}
