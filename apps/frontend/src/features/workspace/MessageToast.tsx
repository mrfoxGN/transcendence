import { useEffect, useRef } from 'react';
import { i18nText } from '../../shared/i18n/ui';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { useToasts } from '../../shared/notifications/ToastProvider';
import type { MessageNotice } from './workspace-chat';
import type { Member } from './workspace-tasks';

/** Adapt chat notices to the shared popup without changing chat delivery or unread state. */
export function MessageToast({
  notice,
  members,
  workspaceName,
  onOpen,
  onDismiss,
}: {
  notice: MessageNotice;
  members: Member[];
  workspaceName: string;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const { language } = useLanguage();
  const { notify, dismiss } = useToasts();
  const callbacks = useRef({ onOpen, onDismiss });

  callbacks.current = { onOpen, onDismiss };

  const member = members.find((item) => item.userId === notice.message.senderId);
  const sender = member?.username ?? i18nText('Workspace member');
  const avatar = member?.avatarUrl;
  const id = 'message-' + notice.threadId;

  useEffect(() => {
    notify({
      id,
      kind: 'message',
      title: sender,
      message: notice.message.content,
      context: notice.threadId === 'team' ? workspaceName : i18nText('Direct message'),
      avatar: { name: sender, url: avatar },
      count: notice.count,
      version: notice.message.id + ':' + notice.count,
      onOpen: () => callbacks.current.onOpen(),
      onDismiss: () => callbacks.current.onDismiss(),
    });
  }, [
    id,
    notice.message.id,
    notice.message.content,
    notice.count,
    notice.threadId,
    sender,
    avatar,
    workspaceName,
    language,
    notify,
  ]);

  useEffect(() => () => dismiss(id, false), [id, dismiss]);

  return null;
}
