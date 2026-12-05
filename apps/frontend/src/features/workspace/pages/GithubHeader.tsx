import { SafeExternalLink } from '../../../shared/security/SafeExternalLink';
import { Button } from '../../../shared/ui';
import { i18nText } from '../../../shared/i18n/ui';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import { ActionMenu } from '../WorkspaceControls';

interface GithubHeaderProps {
  repositoryUrl: string;
  owner: boolean;
  busy: boolean;
  onSync: () => void;
  onDisconnect: () => void;
}

export function GithubHeader({
  repositoryUrl,
  owner,
  busy,
  onSync,
  onDisconnect,
}: GithubHeaderProps) {
  useLanguage();

  return (
    <div className="wu-github-header-actions">
      <SafeExternalLink
        className="wu-button wu-button--secondary wu-button--with-icon"
        href={repositoryUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        {i18nText('View on GitHub')} <ArrowUpRight size={15} aria-hidden="true" />
      </SafeExternalLink>
      {owner && (
        <>
          <Button
            variant="primary"
            className="wu-button--with-icon"
            type="button"
            disabled={busy}
            onClick={onSync}
          >
            <RefreshCw size={15} aria-hidden="true" />
            {busy ? i18nText('Syncing…') : i18nText('Sync')}
          </Button>
          {!busy && (
            <ActionMenu
              label={i18nText('Repository actions')}
              actions={[
                {
                  get label() {
                    return i18nText('Disconnect repository');
                  },
                  run: onDisconnect,
                },
              ]}
            />
          )}
        </>
      )}
    </div>
  );
}
