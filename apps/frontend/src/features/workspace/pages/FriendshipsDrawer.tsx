import { useFeedbackToast } from '../../../shared/notifications/ToastProvider';
import { useEffect, useId, useState } from 'react';
import { MessageCircle, RefreshCw, Search, UserMinus, UserRoundPlus } from 'lucide-react';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { i18nText, i18nLabel } from '../../../shared/i18n/ui';
import {
  Avatar,
  Button,
  Dialog,
  IconButton,
  IconTile,
  Input,
  IllustratedEmptyState,
  Tabs,
} from '../../../shared/ui';
import { useFriendships, type FriendUser, type Friendship } from '../useFriendships';
import type { Member } from '../workspace-tasks';
import './friendships.css';

type View = 'friends' | 'received' | 'sent' | 'find';

export function FriendshipsDrawer({
  token,
  profileId,
  roster,
  onClose,
  onMessage,
  initialView = 'friends',
}: {
  initialView?: View;
  token: string;
  profileId: string;
  roster: Member[];
  onClose: () => void;
  onMessage: (person: FriendUser) => Promise<void>;
}) {
  useLanguage();

  const state = useFriendships(token);
  const id = useId();
  const [view, setView] = useState<View>(initialView);

  useEffect(() => setView(initialView), [initialView]);

  const [query, setQuery] = useState('');
  const [removing, setRemoving] = useState<FriendUser>();
  const [messageBusy, setMessageBusy] = useState('');
  const [messageError, setMessageError] = useState('');

  useFeedbackToast(messageError);

  const friends = state.data?.friends ?? [];
  const received = state.data?.requests.filter((item) => item.requestedById !== profileId) ?? [];
  const sent = state.data?.requests.filter((item) => item.requestedById === profileId) ?? [];
  const busy = !!state.pendingId || !!messageBusy;

  const matches = (person: FriendUser) =>
    person.username.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());

  const relationship = (userId: string) =>
    [...friends, ...received, ...sent].find((item) => item.otherUser.id === userId);

  const rows: { person: FriendUser; item?: Friendship }[] =
    view === 'find'
      ? roster
          .filter((person) => person.userId !== profileId)
          .map((person) => ({
            person: { id: person.userId, username: person.username, avatarUrl: person.avatarUrl },
            item: relationship(person.userId),
          }))
      : (view === 'friends' ? friends : view === 'received' ? received : sent).map((item) => ({
          person: item.otherUser,
          item,
        }));
  const shown = rows.filter((row) => matches(row.person));
  const tabs: { value: View; label: string }[] = [
    { value: 'friends', label: i18nText('Friends') + ' (' + friends.length + ')' },
    { value: 'received', label: i18nText('Received') + ' (' + received.length + ')' },
    { value: 'sent', label: i18nText('Sent') + ' (' + sent.length + ')' },
    { value: 'find', label: i18nText('Find teammates') },
  ];

  async function message(person: FriendUser) {
    if (busy) return;

    setMessageBusy(person.id);
    setMessageError('');

    try {
      await onMessage(person);
    } catch {
      setMessageError('Could not open the conversation.');
    } finally {
      setMessageBusy('');
    }
  }

  return (
    <Dialog
      title={i18nText('People')}
      closeLabel={i18nText('Close people')}
      closeDisabled={busy}
      onClose={onClose}
      className="wu-people-drawer"
    >
      <div className="wu-people-intro">
        <IconTile>
          <UserRoundPlus size={20} />
        </IconTile>
        <div>
          <h3>{i18nText('Stay connected')}</h3>
          <p>{i18nText('Manage friends and requests across your workspaces.')}</p>
        </div>
        <IconButton
          aria-label={i18nText('Refresh people')}
          title={i18nText('Refresh people')}
          disabled={state.loading || busy}
          onClick={() => void state.refresh()}
        >
          <RefreshCw size={16} />
        </IconButton>
      </div>
      <Tabs
        items={tabs}
        value={view}
        onChange={(next) => {
          setView(next);
          setRemoving(undefined);
        }}
        label={i18nText('People views')}
        idPrefix={id}
        panelId={id + '-panel'}
        className="wu-people-tabs"
      />
      <label className="wu-chat-search wu-people-search">
        <Search size={16} aria-hidden="true" />
        <Input
          type="search"
          aria-label={i18nText('Search people in this list')}
          placeholder={i18nText('Search by name')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <section
        role="tabpanel"
        id={id + '-panel'}
        aria-labelledby={id + '-tab-' + view}
        aria-busy={state.loading}
        className="wu-people-content"
      >
        {view === 'find' && (
          <p className="wu-muted">
            {i18nText(
              'Find people from this workspace. Friends and requests appear across all your workspaces.',
            )}
          </p>
        )}
        {state.notice && <p className="wu-people-notice">{i18nLabel(state.notice)}</p>}
        {(state.error || messageError) && (
          <div className="wu-people-error">
            <p>{i18nLabel(state.error || messageError)}</p>
            {state.error && (
              <Button disabled={busy || state.loading} onClick={() => void state.refresh()}>
                {i18nText('Try again')}
              </Button>
            )}
          </div>
        )}
        {!state.data && state.loading ? (
          <p role="status">{i18nText('Loading people…')}</p>
        ) : state.data && !shown.length ? (
          <IllustratedEmptyState
            compact
            kind={query ? 'search' : 'team'}
            title={
              query
                ? i18nText('No matching people')
                : view === 'friends'
                  ? i18nText('No friends yet')
                  : view === 'received'
                    ? i18nText('No incoming requests')
                    : view === 'sent'
                      ? i18nText('No outgoing requests')
                      : i18nText('No other workspace members')
            }
            detail={
              view === 'friends' && !query
                ? i18nText('Find a teammate and send your first friend request.')
                : undefined
            }
            action={view === 'friends' && !query ? i18nText('Find teammates') : undefined}
            onAction={() => setView('find')}
          />
        ) : (
          <ul className="wu-people-list">
            {shown.map(({ person, item }) => (
              <li key={person.id} className="wu-people-row" data-person-id={person.id}>
                <span className="wu-people-avatar">
                  <Avatar
                    initials={person.username
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((word) => word[0])
                      .join('')
                      .toUpperCase()}
                  />
                  {person.avatarUrl && (
                    <img
                      src={person.avatarUrl}
                      alt=""
                      onError={(event) => {
                        event.currentTarget.style.display = 'none';
                      }}
                    />
                  )}
                </span>
                <div className="wu-people-name">
                  <strong>{person.username}</strong>
                  <small>
                    {item?.status === 'ACCEPTED'
                      ? i18nText('Friend')
                      : item
                        ? item.requestedById === profileId
                          ? i18nText('Request sent')
                          : i18nText('Wants to connect')
                        : i18nText('Workspace member')}
                  </small>
                </div>
                <div className="wu-people-actions">
                  {item?.status === 'ACCEPTED' ? (
                    <>
                      <Button disabled={busy} onClick={() => void message(person)}>
                        <MessageCircle size={15} />
                        {messageBusy === person.id ? i18nText('Opening…') : i18nText('Message')}
                      </Button>
                      <IconButton
                        disabled={busy}
                        aria-label={i18nText('Remove friend: {name}', { name: person.username })}
                        title={i18nText('Remove friend')}
                        onClick={() => setRemoving(person)}
                      >
                        <UserMinus size={16} />
                      </IconButton>
                    </>
                  ) : item ? (
                    item.requestedById === profileId ? (
                      <Button disabled={busy} onClick={() => void state.act('cancel', item.id)}>
                        {i18nText('Cancel request')}
                      </Button>
                    ) : (
                      <>
                        <Button
                          variant="primary"
                          disabled={busy}
                          onClick={() => void state.act('accept', item.id)}
                        >
                          {i18nText('Accept')}
                        </Button>
                        <Button disabled={busy} onClick={() => void state.act('reject', item.id)}>
                          {i18nText('Decline')}
                        </Button>
                      </>
                    )
                  ) : (
                    <Button
                      variant="primary"
                      disabled={busy || !state.data || state.loading}
                      onClick={() => void state.act('request', person.id)}
                    >
                      <UserRoundPlus size={15} />
                      {i18nText('Add friend')}
                    </Button>
                  )}
                </div>
                {removing?.id === person.id && (
                  <div className="wu-people-confirm">
                    <p>{i18nText('Remove {name} from your friends?', { name: person.username })}</p>
                    <Button disabled={busy} onClick={() => setRemoving(undefined)}>
                      {i18nText('Cancel')}
                    </Button>
                    <Button
                      variant="danger"
                      disabled={busy}
                      onClick={() =>
                        void state.act('remove', person.id).then((success) => {
                          if (success) setRemoving(undefined);
                        })
                      }
                    >
                      {i18nText('Remove friend')}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </Dialog>
  );
}
