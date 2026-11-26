import { Check, ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { useHoverPopover } from '../../shared/controls/useHoverPopover';
import { Input } from '../../shared/ui';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { SessionExpired, signOut } from '../auth/session';
import { canSearchWorkspaces, recentWorkspaceIds } from './workspace-history';
import { listActiveWorkspaces, type Workspace } from './workspace-picker-api';

type WorkspaceSwitcherProps = {
  workspaceId: string;
  workspaceName: string;
  token: string | null;
  profileId: string;
};

function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word.charAt(0))
      .join('')
      .toUpperCase() || 'W'
  );
}

export function WorkspaceSwitcher({
  workspaceId,
  workspaceName,
  token,
  profileId,
}: WorkspaceSwitcherProps) {
  const { t } = useLanguage();
  const popoverId = useId();
  const [workspaces, setWorkspaces] = useState<Workspace[]>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const showSearch = canSearchWorkspaces(workspaces?.length ?? 0);
  const query = showSearch ? search.trim().toLowerCase() : '';
  const recent = recentWorkspaceIds(profileId);
  const visible = workspaces?.filter((workspace) => workspace.name.toLowerCase().includes(query));
  const recentWorkspaces = query
    ? []
    : recent.flatMap((id) => visible?.filter((workspace) => workspace.id === id) ?? []);
  const otherWorkspaces =
    visible?.filter((workspace) => !recentWorkspaces.includes(workspace)) ?? [];

  async function loadWorkspaces() {
    if (!token || loading) return;
    setLoading(true);
    setFailed(false);
    try {
      setWorkspaces(await listActiveWorkspaces(token));
    } catch (error) {
      if (error instanceof SessionExpired) signOut(true);
      else setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  const menu = useHoverPopover<HTMLElement>(() => {
    void loadWorkspaces();
  });

  function renderList(items: Workspace[]) {
    return (
      <ul>
        {items.map((workspace) => (
          <li key={workspace.id}>
            {workspace.id === workspaceId ? (
              <span className="wu-workspace-option" aria-current="true">
                <span className="wu-workspace-monogram" aria-hidden="true">
                  {initials(workspaceName)}
                </span>
                <span>{workspaceName}</span>
                <Check size={16} aria-hidden="true" />
              </span>
            ) : (
              <a
                className="wu-workspace-option"
                href={'/workspaces/' + encodeURIComponent(workspace.id)}
              >
                <span className="wu-workspace-monogram" aria-hidden="true">
                  {initials(workspace.name)}
                </span>
                <bdi>{workspace.name}</bdi>
              </a>
            )}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <>
      <button
        {...menu.triggerProps}
        className="wu-workspace-switcher"
        type="button"
        aria-label={t('currentWorkspace', { name: workspaceName })}
        title={t('switchWorkspace')}
        popoverTarget={popoverId}
      >
        <span className="wu-workspace-monogram" aria-hidden="true">
          {initials(workspaceName)}
        </span>
        <span>
          <strong>
            <bdi>{workspaceName}</bdi>
          </strong>
          <small>{t('developerWorkspace')}</small>
        </span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      <nav
        {...menu.panelProps}
        id={popoverId}
        popover="auto"
        className="wu-workspace-popover"
        aria-label={t('switchWorkspace')}
      >
        <strong className="wu-workspace-popover-title">{t('yourWorkspaces')}</strong>
        {loading && <p role="status">{t('loadingWorkspaces')}</p>}
        {failed && (
          <div>
            <p role="alert">{t('workspaceLoadError')}</p>
            <button className="wu-text-button" type="button" onClick={() => void loadWorkspaces()}>
              {t('retry')}
            </button>
          </div>
        )}
        {workspaces?.length === 0 && <p>{t('noWorkspaces')}</p>}
        {showSearch && (
          <label className="wu-field-label wu-workspace-search">
            {t('searchWorkspaces')}
            <Input
              type="search"
              placeholder={t('workspaceName')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
        )}
        {query && !visible?.length && <p role="status">{t('noMatchingWorkspaces')}</p>}
        {!!recentWorkspaces.length && (
          <>
            <strong className="wu-workspace-popover-title">{t('recentWorkspaces')}</strong>
            {renderList(recentWorkspaces)}
          </>
        )}
        {!!otherWorkspaces.length && (
          <>
            {!!recentWorkspaces.length && (
              <strong className="wu-workspace-popover-title">{t('otherWorkspaces')}</strong>
            )}
            {renderList(otherWorkspaces)}
          </>
        )}
        <a className="wu-workspace-manage" href="/workspaces">
          {t('manageWorkspaces')}
        </a>
      </nav>
    </>
  );
}
