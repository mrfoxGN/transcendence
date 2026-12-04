import { useState, type ReactNode } from 'react';
import { MessageSquare } from 'lucide-react';
import { Button, Dialog } from '../../shared/ui';
import { i18nError, i18nText } from '../../shared/i18n/ui';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { getLocale } from '../../shared/i18n/locale';
import { Avatar, Pill } from './components';
import type { Member } from './workspace-tasks';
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

export function MemberProfileDrawer({
  member,
  profileId,
  workspaceName,
  onClose,
  onMessage,
}: {
  member: Member;
  profileId: string;
  workspaceName: string;
  onClose: () => void;
  onMessage?: (member: Member) => Promise<void>;
}) {
  useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [imageFailed, setImageFailed] = useState(false);
  const joined = new Date(member.joinedAt);

  async function messageMember() {
    if (!onMessage || busy) return;
    setBusy(true);
    setError('');
    try {
      await onMessage(member);
      onClose();
    } catch (error) {
      setError(i18nError(error instanceof Error ? error.message : 'Could not start conversation.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={i18nText('Member profile')} onClose={onClose} className="wu-member-profile">
      <div className="wu-member-profile-identity">
        {member.avatarUrl && !imageFailed ? (
          <img
            src={member.avatarUrl}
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
      {error && <p role="alert">{error}</p>}
      {onMessage && member.userId !== profileId && (
        <Button
          variant="primary"
          className="wu-button--with-icon"
          disabled={busy}
          onClick={() => void messageMember()}
        >
          <MessageSquare size={16} aria-hidden="true" />
          {busy ? i18nText('Opening conversation…') : i18nText('Message')}
        </Button>
      )}
    </Dialog>
  );
}
