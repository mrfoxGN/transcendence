import { safeImageUrl } from '../../../shared/security/safe-url';
import { MemberProfileButton, MemberProfileDrawer } from '../MemberProfileDrawer';
import { i18nError, i18nLabel, i18nText } from '../../../shared/i18n/ui';
import { Button, Icon, Input } from '../../../shared/ui';
import { getLocale } from '../../../shared/i18n/locale';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { Mail, Search, UserRoundPlus } from 'lucide-react';
import { useState } from 'react';
import { IllustratedEmptyState } from '../../../shared/illustrations/EmptyIllustration';
import { Avatar, Panel, Pill } from '../components';
import type { PageHeading } from '../types';
import { workspaceRequest } from '../workspace-api';
import type { Member } from '../workspace-tasks';
import { ActionMenu, Drawer, LoadingPanel } from '../WorkspaceControls';

export type TeamInvitation = {
  id: string;
  invitedEmail: string | null;
  expiresAt: string | null;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED';
};

export function TeamPage({
  pageHeading,
  workspaceName,
  members,
  loadError,
  retry,
  path,
  token,
  profileId,
  onInvite,
  invitations,
  delivery,
  onDelivery,
  refreshWorkspace,
  archived = false,
  onMessage,
}: {
  pageHeading: PageHeading;
  workspaceName: string;
  members?: Member[];
  loadError: boolean;
  retry: () => void;
  path: string;
  token: string | null;
  profileId: string;
  onInvite: () => void;
  invitations: { items?: TeamInvitation[]; error: boolean; retry: () => void };
  delivery?: TeamInvitation;
  onDelivery: (invitation?: TeamInvitation) => void;
  refreshWorkspace: () => void;
  archived?: boolean;
  onMessage: (member: Member) => Promise<void>;
}) {
  useLanguage();

  const owner = members?.some((member) => member.userId === profileId && member.isOwner);
  const [profileMemberId, setProfileMemberId] = useState<string>();
  const profileMember = members?.find((member) => member.userId === profileMemberId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [confirmation, setConfirmation] = useState<{
    title: string;
    action: string;
    detail: string;
    run: () => Promise<void>;
  }>();
  const visibleMembers = members?.filter((person) =>
    person.username.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const statuses = {
    PENDING: 'Pending',
    ACCEPTED: 'Accepted',
    REJECTED: 'Declined',
    CANCELLED: 'Revoked',
    EXPIRED: 'Expired',
  };

  async function runAction(action: () => Promise<void>) {
    if (!token || busy) return;

    setBusy(true);
    setError('');

    try {
      await action();
      setConfirmation(undefined);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not complete this action.');
    } finally {
      setBusy(false);
    }
  }

  function confirm(title: string, action: string, detail: string, run: () => Promise<void>) {
    setError('');
    setConfirmation({ title, action, detail, run });
  }

  return (
    <>
      {profileMember && (
        <MemberProfileDrawer
          token={token}
          key={profileMember.userId}
          member={profileMember}
          profileId={profileId}
          workspaceName={workspaceName}
          onClose={() => setProfileMemberId(undefined)}
          onMessage={archived ? undefined : onMessage}
        />
      )}
      {pageHeading(
        owner && !archived ? (
          <Button
            variant="primary"
            className="wu-button--with-icon"
            type="button"
            onClick={onInvite}
          >
            <UserRoundPlus size={15} aria-hidden="true" />
            {i18nText('Invite member')}{' '}
          </Button>
        ) : (
          !owner && members?.some((member) => member.userId === profileId) && (
            <Button
              variant="secondary"
              type="button"
              onClick={() =>
                confirm(
                  'Leave this workspace?',
                  'Leave workspace',
                  'You’ll lose access and your tasks will become unassigned.',
                  async () => {
                    await workspaceRequest(path + '/membership', token, { method: 'DELETE' });
                    location.replace('/workspaces');
                  },
                )
              }
            >
              {i18nText('Leave workspace')}{' '}
            </Button>
          )
        ),
      )}
      <Panel className="wu-content-panel wu-team-panel">
        <div className="wu-panel-heading">
          <div>
            <h2>
              {i18nText('People')}
              {members ? ' (' + members.length + ')' : ''}
            </h2>
            <p>
              {i18nText('Members with access to')} {workspaceName}.
            </p>
          </div>
        </div>
        {!!members?.length && (
          <label className="wu-list-search">
            <Search size={16} aria-hidden="true" />
            <Input
              type="search"
              aria-label={i18nText('Search members')}
              placeholder={i18nText('Search members')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        )}
        {loadError ? (
          <p role="alert">
            {i18nText('Could not load members.')}{' '}
            <button className="wu-text-button" onClick={retry}>
              {i18nText('Try again')}{' '}
            </button>
          </p>
        ) : !members || !visibleMembers ? (
          <LoadingPanel label={i18nText('Loading workspace members')} />
        ) : !members.length ? (
          <IllustratedEmptyState
            kind="team"
            title={i18nText('Make room for your team')}
            detail={i18nText('Invite someone to start collaborating.')}
            action={owner && !archived ? i18nText('Invite member') : undefined}
            onAction={onInvite}
          />
        ) : !visibleMembers.length ? (
          <IllustratedEmptyState
            compact
            kind="search"
            title={i18nText('No matching members')}
            action={i18nText('Clear search')}
            onAction={() => setQuery('')}
          />
        ) : (
          <div className="wu-table-wrap">
            <table className="wu-table wu-team-table">
              <thead>
                <tr>
                  <th scope="col">{i18nText('Member')}</th>
                  <th scope="col">{i18nText('Role')}</th>
                  <th scope="col">{i18nText('Joined')}</th>
                  <th scope="col">
                    <span className="wu-visually-hidden">{i18nText('Actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleMembers.map((person) => (
                  <tr key={person.userId}>
                    <td data-label="Member" data-label-text={i18nLabel('Member')}>
                      <span className="wu-person">
                        <MemberProfileButton member={person} onSelect={setProfileMemberId}>
                          {safeImageUrl(person.avatarUrl) ? (
                            <img
                              className="wu-avatar"
                              src={safeImageUrl(person.avatarUrl)}
                              alt=""
                            />
                          ) : (
                            <Avatar
                              initials={person.username.slice(0, 2).toUpperCase()}
                              preview={false}
                            />
                          )}
                          <strong>{person.username}</strong>
                          {person.userId === profileId && <small>{i18nText('You')}</small>}
                        </MemberProfileButton>
                      </span>
                    </td>
                    <td data-label="Role" data-label-text={i18nLabel('Role')}>
                      <Pill tone={person.isOwner ? 'blue' : 'neutral'}>
                        {person.isOwner ? i18nText('Owner') : i18nText('Member')}
                      </Pill>
                    </td>
                    <td data-label="Joined" data-label-text={i18nLabel('Joined')}>
                      {new Date(person.joinedAt).toLocaleDateString(getLocale())}
                    </td>
                    <td
                      className="wu-team-actions"
                      data-label="Actions"
                      data-label-text={i18nLabel('Actions')}
                    >
                      {owner && !archived && !person.isOwner && (
                        <ActionMenu
                          label={i18nText('Actions for') + ' ' + person.username}
                          actions={[
                            {
                              get label() {
                                return i18nText('Transfer ownership');
                              },
                              run: () =>
                                confirm(
                                  i18nText('Transfer ownership to {v0}?', { v0: person.username }),
                                  'Transfer ownership',
                                  'They’ll manage this workspace. You’ll stay as a member.',
                                  async () => {
                                    await workspaceRequest(
                                      path + '/owner/' + person.userId,
                                      token,
                                      { method: 'PATCH' },
                                    );
                                    refreshWorkspace();
                                    retry();
                                  },
                                ),
                            },
                            {
                              get label() {
                                return i18nText('Remove member');
                              },
                              run: () =>
                                confirm(
                                  i18nText('Remove {v0}?', { v0: person.username }),
                                  'Remove member',
                                  'They’ll lose access and their tasks will become unassigned.',
                                  async () => {
                                    await workspaceRequest(
                                      path + '/members/' + person.userId,
                                      token,
                                      { method: 'DELETE' },
                                    );
                                    retry();
                                  },
                                ),
                            },
                          ]}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {owner && (
        <Panel className="wu-content-panel wu-team-invitations">
          <div className="wu-panel-heading">
            <h2>{i18nText('Invitations')}</h2>
          </div>
          {!archived && delivery && (
            <div role="status" className="wu-invitation-success">
              <p>
                {i18nText(
                  'Invitation created successfully. The registered DevUP user can accept or decline it from their notifications.',
                )}{' '}
              </p>
              <button className="wu-text-button" type="button" onClick={() => onDelivery()}>
                {i18nText('Dismiss')}{' '}
              </button>
            </div>
          )}
          {!confirmation && error && <p role="alert">{i18nError(error)}</p>}
          {invitations.error ? (
            <p role="alert">
              {i18nText('Could not load invitations.')}{' '}
              <button type="button" className="wu-text-button" onClick={invitations.retry}>
                {i18nText('Try again')}{' '}
              </button>
            </p>
          ) : !invitations.items ? (
            <LoadingPanel label={i18nText('Loading invitations')} />
          ) : !invitations.items.length ? (
            <IllustratedEmptyState
              compact
              kind="invitations"
              title={i18nText('No invitations yet')}
              detail={i18nText('Invite someone to join this workspace.')}
              action={!archived ? i18nText('Invite member') : undefined}
              onAction={onInvite}
            />
          ) : (
            <ul
              className="wu-document-list wu-invitation-list"
              aria-label={i18nText('Workspace invitations')}
            >
              {invitations.items.map((invitation) => (
                <li key={invitation.id}>
                  <div className="wu-invitation-identity">
                    <span className="wu-invitation-icon" aria-hidden="true">
                      <Icon icon={Mail} size={17} />
                    </span>
                    <div className="wu-invitation-copy">
                      <strong>
                        <bdi>{invitation.invitedEmail || i18nText('Workspace invitation')}</bdi>
                      </strong>
                      <span className="wu-invitation-detail">
                        {(invitation.status === 'PENDING' || invitation.status === 'EXPIRED') &&
                        invitation.expiresAt ? (
                          <time dateTime={invitation.expiresAt}>
                            {invitation.status === 'EXPIRED'
                              ? i18nText('Expired') + ' '
                              : i18nText('Expires') + ' '}
                            {new Date(invitation.expiresAt).toLocaleDateString(getLocale())}
                          </time>
                        ) : invitation.invitedEmail ? (
                          'Workspace invitation'
                        ) : (
                          'Access to ' + workspaceName
                        )}
                      </span>
                    </div>
                  </div>
                  <Pill
                    tone={
                      invitation.status === 'ACCEPTED'
                        ? 'mint'
                        : invitation.status === 'PENDING'
                          ? 'violet'
                          : invitation.status === 'EXPIRED'
                            ? 'orange'
                            : 'neutral'
                    }
                  >
                    {i18nLabel(statuses[invitation.status])}
                  </Pill>
                  <div className="wu-invitation-actions">
                    {!archived &&
                      (invitation.status === 'PENDING' || invitation.status === 'EXPIRED') && (
                        <ActionMenu
                          label={
                            i18nText('Invitation actions for') +
                            ' ' +
                            (invitation.invitedEmail || 'this invitation')
                          }
                          actions={[
                            {
                              get label() {
                                return i18nText('Revoke invitation');
                              },
                              run: () =>
                                confirm(
                                  'Revoke this invitation?',
                                  'Revoke invitation',
                                  'The recipient will need a new invitation to join.',
                                  async () => {
                                    await workspaceRequest(
                                      path + '/invitations/' + invitation.id + '/cancel',
                                      token,
                                      { method: 'PATCH' },
                                    );

                                    if (delivery?.id === invitation.id) onDelivery();

                                    invitations.retry();
                                  },
                                ),
                            },
                          ]}
                        />
                      )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
      {confirmation && (
        <Drawer
          title={i18nLabel(confirmation.title)}
          confirmation
          onClose={() => {
            if (!busy) setConfirmation(undefined);
          }}
        >
          <p>{i18nLabel(confirmation.detail)}</p>
          {error && <p role="alert">{i18nError(error)}</p>}
          <div className="wu-modal-actions">
            <button
              className="wu-button wu-button--secondary"
              autoFocus
              disabled={busy}
              onClick={() => setConfirmation(undefined)}
            >
              {i18nText('Cancel')}{' '}
            </button>
            <button
              className="wu-button wu-button--primary"
              disabled={busy}
              onClick={() => void runAction(confirmation.run)}
            >
              {i18nLabel(confirmation.action)}
            </button>
          </div>
        </Drawer>
      )}
    </>
  );
}
