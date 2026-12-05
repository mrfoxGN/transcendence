import { safeImageUrl } from '../../../shared/security/safe-url';
import { SafeExternalLink } from '../../../shared/security/SafeExternalLink';
import { i18nText } from '../../../shared/i18n/ui';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import './github-network.css';

interface Collaborator {
  login: string;
  avatarUrl: string;
  profileUrl: string;
  role: string;
  isOwner: boolean;
}

interface GithubDevelopmentNetworkProps {
  collaborators?: Collaborator[];
  error?: string;
  onRetry: () => void;
  onViewAll: () => void;
}

export function GithubDevelopmentNetwork({
  collaborators,
  error,
  onRetry,
  onViewAll,
}: GithubDevelopmentNetworkProps) {
  useLanguage();

  const visible = [...(collaborators ?? [])]
    .sort((a, b) => Number(b.isOwner) - Number(a.isOwner))
    .slice(0, 4);

  return (
    <section className="wu-github-network">
      <header className="wu-github-network__heading">
        <h2>{i18nText('Collaborators')}</h2>
        <button type="button" className="wu-text-button" onClick={onViewAll}>
          {i18nText('View all')}{' '}
        </button>
      </header>
      {error ? (
        <div role="alert">
          <p>{i18nText('Could not load collaborators.')}</p>
          <button className="wu-text-button" type="button" onClick={onRetry}>
            {i18nText('Try again')}{' '}
          </button>
        </div>
      ) : !collaborators ? (
        <p role="status">{i18nText('Loading collaborators…')}</p>
      ) : !visible.length ? (
        <p>{i18nText('No collaborators found.')}</p>
      ) : (
        <ul className="wu-github-people-list">
          {visible.map((person) => (
            <li key={person.login}>
              <SafeExternalLink href={person.profileUrl} target="_blank" rel="noopener noreferrer">
                <span className="wu-github-person-avatar" aria-hidden="true">
                  {person.login.slice(0, 2).toUpperCase()}
                  <img
                    src={safeImageUrl(person.avatarUrl)}
                    alt=""
                    loading="lazy"
                    onError={(event) => {
                      event.currentTarget.style.display = 'none';
                    }}
                  />
                </span>
                <span>
                  {person.login}
                  <small>{person.isOwner ? i18nText('Owner') : person.role}</small>
                </span>
              </SafeExternalLink>
            </li>
          ))}
        </ul>
      )}
      {collaborators && (
        <p className="wu-github-network__footer">
          {collaborators.length} {i18nText('collaborators with repository access')}{' '}
        </p>
      )}
    </section>
  );
}
