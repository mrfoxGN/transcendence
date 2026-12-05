import { safeImageUrl } from '../../shared/security/safe-url';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Check, Clock3, MessageSquare, UserRoundPlus } from 'lucide-react';
import { Button, Dialog } from '../../shared/ui';
import { i18nError, i18nText } from '../../shared/i18n/ui';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { getLocale } from '../../shared/i18n/locale';
import { Avatar, Pill } from './components';
import type { Member } from './workspace-tasks';
import { useFriendships, type FriendshipAction } from './useFriendships';
import './member-profile.css';

export function MemberProfileButton({
  member,
  onSelect,
  children,
}: {
  member?: Member;
  onSelect: (id: string) => void;
  children: ReactNode;
}) {
  if (!member) return <>{children}</>;

  return (
    <button
      type="button"
      className="wu-member-profile-trigger"
      aria-label={i18nText('View profile') + ' ' + member.username}
      onClick={() => onSelect(member.userId)}
    >
      {children}
    </button>
  );
}

function MemberProfileActions({
  token,
  member,
  profileId,
  onMessage,
  onClose,
}: {
  token: string;
  member: Member;
  profileId: string;
  onMessage: (member: Member) => Promise<void>;
  onClose: () => void;
}) {
  const friendships = useFriendships(token);
  const [messageBusy, setMessageBusy] = useState(false);
  const [messageError, setMessageError] = useState('');
  const [confirmation, setConfirmation] = useState<'cancel' | 'remove'>();
  const confirmationId = useId();
  const relationship = [
    ...(friendships.data?.friends ?? []),
    ...(friendships.data?.requests ?? []),
  ].find(
    (item) => item.otherUser.id === member.userId && ['ACCEPTED', 'PENDING'].includes(item.status),
  );
  const accepted = relationship?.status === 'ACCEPTED';
  const outgoing = relationship?.requestedById === profileId;
  const busy = messageBusy || !!friendships.pendingId;
  const disabled = busy || friendships.loading;
  const updating = !!friendships.pendingId;

  // A request accepted or cancelled elsewhere must not leave an old action open.
  useEffect(() => setConfirmation(undefined), [relationship?.id, relationship?.status]);

  async function act(action: FriendshipAction) {
    if (disabled) return;
    const id = action === 'request' || action === 'remove' ? member.userId : relationship?.id;
    if (id && (await friendships.act(action, id))) setConfirmation(undefined);
  }

  async function messageMember() {
    if (busy) return;
    setMessageBusy(true);
    setMessageError('');
    try {
      await onMessage(member);
      onClose();
    } catch (error) {
      setMessageError(error instanceof Error ? error.message : 'Could not start conversation.');
    } finally {
      setMessageBusy(false);
    }
  }

  return (
    <>
      <div className="wu-member-profile-actions" aria-busy={busy}>
        <Button
          variant="primary"
          className="wu-button--with-icon"
          disabled={busy}
          onClick={() => void messageMember()}
        >
          <MessageSquare size={16} aria-hidden="true" />
          {messageBusy ? i18nText('Opening conversation…') : i18nText('Message')}
        </Button>
        {!friendships.data ? (
          <Button disabled={disabled} onClick={() => void friendships.refresh()}>
            {friendships.loading ? i18nText('Checking friendship…') : i18nText('Try again')}
          </Button>
        ) : accepted || (relationship && outgoing) ? (
          <Button
            className="wu-button--with-icon"
            disabled={disabled}
            title={accepted ? i18nText('Remove friend') : i18nText('Cancel request')}
            aria-expanded={!!confirmation}
            aria-controls={confirmation ? confirmationId : undefined}
            onClick={() =>
              setConfirmation((current) => (current ? undefined : accepted ? 'remove' : 'cancel'))
            }
          >
            {accepted ? (
              <Check size={16} aria-hidden="true" />
            ) : (
              <Clock3 size={16} aria-hidden="true" />
            )}
            {updating
              ? i18nText('Updating friendship…')
              : accepted
                ? i18nText('Friends')
                : i18nText('Request sent')}
          </Button>
        ) : relationship ? (
          <>
            <Button
              className="wu-button--with-icon"
              disabled={disabled}
              onClick={() => void act('accept')}
            >
              <Check size={16} aria-hidden="true" />
              {updating ? i18nText('Updating friendship…') : i18nText('Accept')}
            </Button>
            <Button disabled={disabled} onClick={() => void act('reject')}>
              {i18nText('Decline')}
            </Button>
          </>
        ) : (
          <Button
            className="wu-button--with-icon"
            disabled={disabled}
            onClick={() => void act('request')}
          >
            <UserRoundPlus size={16} aria-hidden="true" />
            {updating ? i18nText('Updating friendship…') : i18nText('Add friend')}
          </Button>
        )}
      </div>
      {confirmation && relationship && (
        <div
          className="wu-member-profile-confirm"
          id={confirmationId}
          role="group"
          aria-label={
            confirmation === 'remove' ? i18nText('Remove friend') : i18nText('Cancel request')
          }
        >
          <p>
            {confirmation === 'remove'
              ? i18nText('Remove {name} from your friends?', { name: member.username })
              : i18nText('Cancel this friend request?')}
          </p>
          <div className="wu-member-profile-actions">
            <Button disabled={disabled} onClick={() => setConfirmation(undefined)}>
              {i18nText('Cancel')}
            </Button>
            <Button variant="danger" disabled={disabled} onClick={() => void act(confirmation)}>
              {updating
                ? i18nText('Updating friendship…')
                : confirmation === 'remove'
                  ? i18nText('Remove friend')
                  : i18nText('Cancel request')}
            </Button>
          </div>
        </div>
      )}
      {(friendships.error || messageError) && (
        <p role="alert">{i18nError(messageError || friendships.error)}</p>
      )}
    </>
  );
}
export function MemberProfileDrawer({
  token,
  member,
  profileId,
  workspaceName,
  onClose,
  onMessage,
}: {
  token: string | null;
  member: Member;
  profileId: string;
  workspaceName: string;
  onClose: () => void;
  onMessage?: (member: Member) => Promise<void>;
}) {
  useLanguage();
  const [imageFailed, setImageFailed] = useState(false);
  const joined = new Date(member.joinedAt);

  return (
    <Dialog title={i18nText('Member profile')} onClose={onClose} className="wu-member-profile">
      <div className="wu-member-profile-identity">
        {safeImageUrl(member.avatarUrl) && !imageFailed ? (
          <img
            src={safeImageUrl(member.avatarUrl)}
            alt=""
            className="wu-member-profile-avatar"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <Avatar initials={member.username.slice(0, 2).toUpperCase()} preview={false} />
        )}
        <h3>{member.username}</h3>
        {member.userId === profileId && <small>{i18nText('You')}</small>}
        <Pill tone={member.isOwner ? 'blue' : 'neutral'}>
          {i18nText(member.isOwner ? 'Owner' : 'Member')}
        </Pill>
      </div>
      <dl className="wu-member-profile-facts">
        <div>
          <dt>{i18nText('Workspace')}</dt>
          <dd>{workspaceName}</dd>
        </div>
        {Number.isFinite(joined.getTime()) && (
          <div>
            <dt>{i18nText('Joined')}</dt>
            <dd>
              {joined.toLocaleDateString(getLocale(), {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </dd>
          </div>
        )}
      </dl>
      {token && onMessage && member.userId !== profileId && (
        <MemberProfileActions
          token={token}
          member={member}
          profileId={profileId}
          onMessage={onMessage}
          onClose={onClose}
        />
      )}
    </Dialog>
  );
}
