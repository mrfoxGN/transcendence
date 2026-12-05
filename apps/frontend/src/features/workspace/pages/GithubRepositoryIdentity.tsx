import { SafeExternalLink } from '../../../shared/security/SafeExternalLink';
import { i18nText } from '../../../shared/i18n/ui';
import { getLocale } from '../../../shared/i18n/locale';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { ArrowUpRight, GitBranch, Globe2, RefreshCw } from 'lucide-react';

interface GithubRepositoryIdentityProps {
  fullName: string;
  repositoryUrl: string;
  defaultBranch: string;
  lastSyncedAt: string | null;
}

export function GithubRepositoryIdentity({
  fullName,
  repositoryUrl,
  defaultBranch,
  lastSyncedAt,
}: GithubRepositoryIdentityProps) {
  useLanguage();

  return (
    <section className="wu-github-repository" aria-label={i18nText('Connected GitHub repository')}>
      <div className="wu-github-repository__content">
        <div className="wu-github-repository__eyebrow">
          {i18nText('Connected repository')}
          <span className="wu-github-repository__connected">{i18nText('Connected')}</span>
        </div>
        <h2>
          <SafeExternalLink href={repositoryUrl} target="_blank" rel="noopener noreferrer">
            {fullName}
            <ArrowUpRight size={19} aria-hidden="true" />
          </SafeExternalLink>
        </h2>

        <div className="wu-github-repository__badges">
          <span className="wu-github-repository__badge">
            <GitBranch size={14} aria-hidden="true" />
            {defaultBranch}
          </span>

          <span className="wu-github-repository__badge">
            <Globe2 size={14} aria-hidden="true" />
            {i18nText('Public')}{' '}
          </span>
        </div>

        <div className="wu-github-repository__sync">
          <RefreshCw size={14} aria-hidden="true" />

          {lastSyncedAt ? (
            <time dateTime={lastSyncedAt}>
              {i18nText('Last synced:')} {new Date(lastSyncedAt).toLocaleString(getLocale())}
            </time>
          ) : (
            <span>{i18nText('Not synchronized yet')}</span>
          )}
        </div>
      </div>
    </section>
  );
}
