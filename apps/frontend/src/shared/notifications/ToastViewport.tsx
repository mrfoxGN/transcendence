import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  MessageCircle,
  TriangleAlert,
  UserRoundPlus,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageProvider';
import { i18nError, i18nLabel, i18nText } from '../i18n/ui';
import { useToasts, type ToastNotice } from './ToastProvider';

function ToastCard({ notice, queued }: { notice: ToastNotice; queued: number }) {
  useLanguage();
  const { dismiss, notify } = useToasts();
  const [hovered, setHovered] = useState(false),
    [focused, setFocused] = useState(false),
    [hidden, setHidden] = useState(document.visibilityState !== 'visible');
  const [busy, setBusy] = useState(false);
  const duration =
    notice.duration === undefined
      ? { message: 6000, 'friend-request': 10000, success: 4500, warning: null, error: null }[
          notice.kind
        ]
      : notice.duration;
  const remaining = useRef(duration ?? 0);
  const dismissLatest = useRef(dismiss);
  dismissLatest.current = dismiss;
  const paused = hovered || focused || hidden || busy;
  const headingId = useId();
  const title = notice.avatar
    ? notice.avatar.name
    : i18nLabel(
        notice.title ??
          {
            message: 'Message',
            'friend-request': 'Friend request',
            success: 'Success',
            warning: 'Warning',
            error: 'Error',
          }[notice.kind],
      );
  const message =
    notice.kind === 'message'
      ? notice.message
      : notice.kind === 'error'
        ? i18nError(notice.message)
        : i18nLabel(notice.message);
  const Icon = {
    message: MessageCircle,
    'friend-request': UserRoundPlus,
    success: CheckCircle2,
    warning: TriangleAlert,
    error: AlertCircle,
  }[notice.kind];
  const initials = notice.avatar?.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  useEffect(() => {
    const update = () => setHidden(document.visibilityState !== 'visible');
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  useEffect(() => {
    remaining.current = duration ?? 0;
  }, [notice.id, notice.version, duration]);
  useEffect(() => {
    if (paused || duration === null) return;
    const started = performance.now();
    const timer = setTimeout(() => dismissLatest.current(notice.id), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (performance.now() - started));
    };
  }, [notice.id, notice.version, duration, paused]);
  async function run(index: number) {
    if (busy) return;
    setBusy(true);
    try {
      if ((await notice.actions![index].run()) !== false) dismiss(notice.id);
    } catch {
      notify({
        id: 'toast-action-error',
        kind: 'error',
        message: 'Could not complete the action. Please try again.',
        version: String(Date.now()),
      });
    } finally {
      setBusy(false);
    }
  }
  const content = (
    <>
      <span className="wu-message-toast-avatar" aria-hidden="true">
        {notice.avatar ? initials : <Icon size={20} />}
        {notice.avatar?.url && (
          <img
            key={notice.avatar.url}
            src={notice.avatar.url}
            alt=""
            onError={(event) => {
              event.currentTarget.style.display = 'none';
            }}
          />
        )}
      </span>
      <span className="wu-message-toast-copy">
        <span className="wu-message-toast-heading">
          <strong id={headingId}>{title}</strong>
          {(notice.count ?? 0) > 1 && (
            <span className="wu-message-toast-count">
              {notice.count} {i18nText('messages')}
            </span>
          )}
        </span>
        {notice.context && (
          <small>
            {notice.kind === 'friend-request' ? i18nLabel(notice.context) : notice.context}
          </small>
        )}
        <span className="wu-message-toast-preview">{message}</span>
      </span>
    </>
  );
  return (
    <section
      className={
        'wu-message-toast wu-notification-toast' + (notice.kind === 'error' ? ' wu-toast' : '')
      }
      data-kind={notice.kind}
      data-notice-id={notice.id}
      aria-labelledby={headingId}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      {notice.onOpen ? (
        <button
          type="button"
          className="wu-message-toast-open"
          onClick={() => {
            if (!busy) {
              dismiss(notice.id);
              notice.onOpen!();
            }
          }}
        >
          {content}
        </button>
      ) : (
        <div className="wu-message-toast-open">{content}</div>
      )}
      <button
        type="button"
        className="wu-message-toast-dismiss"
        aria-label={i18nText('Dismiss notification')}
        disabled={busy}
        onClick={() => dismiss(notice.id)}
      >
        <X size={16} aria-hidden="true" />
      </button>
      {!!notice.actions?.length && (
        <div className="wu-notification-actions" aria-busy={busy}>
          {notice.actions.map((action, index) => (
            <button
              type="button"
              key={action.label}
              className={'wu-button wu-button--' + (action.primary ? 'primary' : 'secondary')}
              disabled={busy}
              onClick={() => void run(index)}
            >
              {i18nLabel(action.label)}
            </button>
          ))}
          {busy && <small role="status">{i18nText('Processing…')}</small>}
        </div>
      )}
      {queued > 0 && (
        <small className="wu-notification-queued">
          {i18nText('{count} more notifications', { count: queued })}
        </small>
      )}
      {duration !== null && (
        <span className="wu-message-toast-track" aria-hidden="true">
          <span
            key={notice.id + ':' + notice.version}
            className="wu-message-toast-progress"
            style={{
              animationDuration: duration + 'ms',
              animationPlayState: paused ? 'paused' : 'running',
            }}
          />
        </span>
      )}
    </section>
  );
}

/** Move the same toast into an open native dialog so feedback remains in its accessible top layer. */
export function ToastViewport() {
  useLanguage();
  const { items } = useToasts();
  const [, refreshFocus] = useState(0);
  useEffect(() => {
    const update = () => refreshFocus((value) => value + 1);
    document.addEventListener('focusin', update);
    return () => document.removeEventListener('focusin', update);
  }, []);
  const anchor = useRef<HTMLSpanElement>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const update = () => {
      const dialogs = [...document.querySelectorAll<HTMLElement>('dialog[open]')];
      const popovers = [
        ...document.querySelectorAll<HTMLElement>(
          '#wu-profile-menu:popover-open,.wu-inbox:popover-open',
        ),
      ];
      setContainer(dialogs.at(-1) ?? popovers.at(-1) ?? anchor.current?.parentElement ?? null);
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['open'],
    });
    document.addEventListener('toggle', update, true);
    return () => {
      observer.disconnect();
      document.removeEventListener('toggle', update, true);
    };
  }, []);
  const focusedId =
    document.activeElement?.closest<HTMLElement>('.wu-notification-toast')?.dataset.noticeId;
  const notice = items.find((item) => item.id === focusedId) ?? items[0];
  const message = notice
    ? notice.kind === 'message'
      ? i18nText('{count} new messages from {sender}', {
          count: notice.count ?? 1,
          sender: notice.avatar?.name ?? '',
        })
      : notice.kind === 'error'
        ? i18nError(notice.message)
        : (notice.avatar ? notice.avatar.name + '. ' : '') + i18nLabel(notice.message)
    : '';
  return (
    <>
      <span ref={anchor} hidden />
      {container &&
        createPortal(
          <>
            <span
              className="wu-message-toast-announcement"
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              {notice?.kind !== 'error' ? message : ''}
            </span>
            <span className="wu-message-toast-announcement" role="alert" aria-atomic="true">
              {notice?.kind === 'error' ? message : ''}
            </span>
            {notice && <ToastCard key={notice.id} notice={notice} queued={items.length - 1} />}
          </>,
          container,
        )}
    </>
  );
}
