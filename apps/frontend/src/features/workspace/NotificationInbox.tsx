import { useFeedbackToast } from '../../shared/notifications/ToastProvider';
import { i18nError, i18nLabel, i18nText } from '../../shared/i18n/ui';
import { Button, Checkbox, Icon, IconButton } from '../../shared/ui';
import { getLocale } from '../../shared/i18n/locale';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import {
  Bell,
  Check,
  CheckCircle2,
  ClipboardCheck,
  MessageCircle,
  MessageSquare,
  Settings2,
  UserRoundPlus,
  Users,
} from 'lucide-react';
import { useEffect, useId, useState, type Ref, type MouseEvent } from 'react';
import { Select } from '../../shared/controls/Select';
import { useHoverPopover } from '../../shared/controls/useHoverPopover';
import { IllustratedEmptyState } from '../../shared/illustrations/EmptyIllustration';
import { jsonRequest, workspaceRequest } from './workspace-api';

const preferenceLabels = {
  assignments: 'Task assignments',
  comments: 'Comments on watched tasks',
  status: 'Task status changes',
};
const invitationLabels: Record<string, string> = {
  ACCEPTED: 'Invitation accepted',
  REJECTED: 'Invitation declined',
  CANCELLED: 'Invitation withdrawn',
  EXPIRED: 'Invitation expired',
  UNAVAILABLE: 'Invitation unavailable',
};

type Preferences = Record<keyof typeof preferenceLabels, boolean>;

type Update = {
  id: string;
  message: string;
  createdAt: string;
  readAt: string | null;
  type: string;
  workspaceId: string | null;
  relatedResourceType: string | null;
  relatedResourceId: string | null;
  invitationStatus?: string;
};

const limit = 20;
const categoryLabels: Record<string, string> = {
  assignments: 'Assignments',
  comments: 'Comments',
  status: 'Status changes',
  invitations: 'Invitations',
  messages: 'Messages',
};
const notificationVisuals: Record<string, { icon: typeof Bell; tone: string; label: string }> = {
  TASK_ASSIGNED: {
    icon: ClipboardCheck,
    tone: 'blue',
    get label() {
      return i18nText('Assignment');
    },
  },
  PROJECT_CREATED: {
    icon: ClipboardCheck,
    tone: 'blue',
    get label() {
      return i18nText('Project created');
    },
  },
  WATCHED_TASK_COMMENT: {
    icon: MessageSquare,
    tone: 'pink',
    get label() {
      return i18nText('Comment');
    },
  },
  WATCHED_TASK_STATUS: {
    icon: CheckCircle2,
    tone: 'violet',
    get label() {
      return i18nText('Status update');
    },
  },
  TASK_DELETED: {
    icon: ClipboardCheck,
    tone: 'violet',
    get label() {
      return i18nText('Task deleted');
    },
  },
  WORKSPACE_INVITATION: {
    icon: Users,
    tone: 'violet',
    get label() {
      return i18nText('Workspace invitation');
    },
  },
  WORKSPACE_INVITATION_ACCEPTED: {
    icon: Users,
    tone: 'violet',
    get label() {
      return i18nText('Invitation update');
    },
  },
  FRIEND_REQUEST: {
    icon: UserRoundPlus,
    tone: 'pink',
    get label() {
      return i18nText('Friend request');
    },
  },
  FRIEND_REQUEST_ACCEPTED: {
    icon: UserRoundPlus,
    tone: 'pink',
    get label() {
      return i18nText('Friend request');
    },
  },
  DIRECT_MESSAGE: {
    icon: MessageCircle,
    tone: 'blue',
    get label() {
      return i18nText('Message');
    },
  },
};

function relativeTime(value: string) {
  const seconds = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 1000));

  if (!Number.isFinite(seconds)) return i18nText('Unknown time');

  if (seconds < 60) return i18nText('Just now');

  const formatter = new Intl.RelativeTimeFormat(getLocale(), { numeric: 'auto', style: 'short' });

  for (const [unit, duration] of [
    ['year', 31536000],
    ['month', 2592000],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ] as const) {
    if (seconds >= duration) return formatter.format(-Math.floor(seconds / duration), unit);
  }

  return i18nText('Just now');
}

export function NotificationInbox({
  token,
  workspaceId,
  triggerRef,
  showBadge = true,
}: {
  token: string | null;
  workspaceId?: string;
  triggerRef?: Ref<HTMLButtonElement>;
  showBadge?: boolean;
}) {
  const { language } = useLanguage();
  const id = useId();
  const [panelPosition, setPanelPosition] = useState({
    left: 12,
    top: 68,
    maxHeight: 540,
  });

  function positionPanel(trigger: HTMLElement) {
    const rect = trigger.getBoundingClientRect();

    const width = Math.min(420, window.innerWidth - 24);

    const left = Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12));

    const top = Math.max(12, Math.min(rect.bottom + 10, window.innerHeight - 180));

    setPanelPosition({ left, top, maxHeight: Math.min(600, window.innerHeight - top - 12) });
  }

  const [updates, setUpdates] = useState<Update[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useFeedbackToast(error);

  const [unreadOnly, setUnreadOnly] = useState(false);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [more, setMore] = useState(false);
  const [category, setCategory] = useState('');
  const [showPreferences, setShowPreferences] = useState(false);
  const [preferences, setPreferences] = useState<Preferences>();
  const [preferenceBusy, setPreferenceBusy] = useState(false);
  const [preferenceError, setPreferenceError] = useState('');

  useFeedbackToast(preferenceError);

  async function loadPreferences() {
    setPreferenceBusy(true);
    setPreferenceError('');

    try {
      setPreferences(await request<Preferences>('/preferences'));
    } catch {
      setPreferenceError('Could not load notification preferences.');
    } finally {
      setPreferenceBusy(false);
    }
  }

  async function savePreference(key: keyof Preferences, enabled: boolean) {
    const previous = preferences?.[key];

    setPreferenceBusy(true);
    setPreferenceError('');
    setPreferences((current) => current && { ...current, [key]: enabled });

    try {
      await workspaceRequest(
        'notifications/preferences',
        token,
        jsonRequest('PATCH', { category: key, enabled }),
      );
    } catch {
      if (previous !== undefined)
        setPreferences((current) => current && { ...current, [key]: previous });

      setPreferenceError('Could not save this preference. Try again.');
    } finally {
      setPreferenceBusy(false);
    }
  }

  async function request<T>(path = '', method = 'GET'): Promise<T> {
    const response = await workspaceRequest('notifications' + path, token, { method });

    return response.json() as Promise<T>;
  }

  async function requestList(path: string): Promise<Update[]> {
    const result = await request<unknown>(path);

    if (!Array.isArray(result)) throw new Error('Invalid notification list response');

    return result as Update[];
  }

  useEffect(() => {
    if (!token) return;

    let active = true;

    const check = () => {
      void request<{ count: number }>('/unread-count')
        .then((result) => {
          if (active) setCount(result.count);
        })
        .catch(() => {});
    };

    check();
    window.addEventListener('focus', check);

    const timer = window.setInterval(check, 30_000);

    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', check);
    };
  }, [token]);

  async function refresh(mark?: string, nextPage = 1, onlyUnread = unreadOnly, filter = category) {
    if (busy || !token) return;

    setBusy(true);
    setError('');

    try {
      if (mark) {
        if (mark === 'all') {
          await request('/read-all', 'PATCH');
          setUpdates((current) =>
            current.map((update) => ({
              ...update,
              readAt: update.readAt ?? new Date().toISOString(),
            })),
          );
        } else {
          const updated = await request<Update>('/' + encodeURIComponent(mark) + '/read', 'PATCH');

          setUpdates((current) =>
            current.map((update) =>
              update.id === mark ? { ...update, readAt: updated.readAt } : update,
            ),
          );
        }
      }

      if (!mark || onlyUnread) {
        if (mark) nextPage = 1;

        const results = await requestList(
          `?limit=${limit}&page=${nextPage}&unreadOnly=${onlyUnread}${filter ? '&category=' + encodeURIComponent(filter) : ''}`,
        );

        setUpdates((current) =>
          nextPage === 1
            ? results
            : [...new Map([...current, ...results].map((item) => [item.id, item])).values()],
        );
        setPage(nextPage);
        setMore(results.length === limit);
      }

      if (mark) focusActiveView();

      void request<{ count: number }>('/unread-count')
        .then((result) => setCount(result.count))
        .catch(() => {});
    } catch {
      setError(mark ? 'Could not mark as read. Try again.' : 'Could not load notifications.');
    } finally {
      setBusy(false);
    }
  }

  async function respond(update: Update, action: 'accept' | 'reject') {
    if (busy || !token || !update.workspaceId || !update.relatedResourceId) return;

    setBusy(true);
    setError('');

    try {
      await workspaceRequest(
        `workspaces/${update.workspaceId}/invitations/${update.relatedResourceId}/${action}`,
        token,
        { method: 'PATCH' },
      );

      const invitationStatus = action === 'accept' ? 'ACCEPTED' : 'REJECTED';

      setUpdates((current) =>
        current.map((item) => (item.id === update.id ? { ...item, invitationStatus } : item)),
      );

      if (!update.readAt) {
        const marked = await request<Update>('/' + update.id + '/read', 'PATCH').catch(
          () => undefined,
        );

        if (marked)
          setUpdates((current) =>
            current.map((item) =>
              item.id === marked.id ? { ...item, readAt: marked.readAt } : item,
            ),
          );

        void request<{ count: number }>('/unread-count')
          .then((result) => setCount(result.count))
          .catch(() => {});
      }

      if (action === 'accept') location.assign('/workspaces/' + update.workspaceId);
      else if (unreadOnly) {
        const results = await requestList(
          `?limit=${limit}&unreadOnly=true${category ? '&category=' + encodeURIComponent(category) : ''}`,
        );

        setUpdates(results);
        setPage(1);
        setMore(results.length === limit);
      }

      if (action === 'reject') focusActiveView();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not update this invitation.');
    } finally {
      setBusy(false);
    }
  }

  function relatedLink(update: Update) {
    if (!update.relatedResourceId || update.type === 'TASK_DELETED') return;

    const workspace = update.workspaceId ?? workspaceId;

    if (!workspace) return;

    const base = '/workspaces/' + encodeURIComponent(workspace);

    if (update.type === 'WORKSPACE_INVITATION' && update.invitationStatus === 'ACCEPTED')
      return base;

    if (update.relatedResourceType === 'workspace_chat') return base + '?page=chat';

    if (update.relatedResourceType === 'task')
      return base + '?page=board&task=' + encodeURIComponent(update.relatedResourceId);

    if (update.relatedResourceType === 'project')
      return base + '?page=projects#project-' + encodeURIComponent(update.relatedResourceId);

    if (update.relatedResourceType === 'direct_conversation')
      return base + '?page=chat#dm-' + encodeURIComponent(update.relatedResourceId);
  }

  const visible = updates.filter((update) => !unreadOnly || !update.readAt);
  const menu = useHoverPopover<HTMLElement>((trigger) => {
    if (trigger) positionPanel(trigger);

    void refresh();
  });
  const menuOpen = menu.triggerProps['aria-expanded'];

  useEffect(() => {
    if (!menuOpen) return;

    const reposition = (event: Event) => {
      if (
        event.type === 'scroll' &&
        event.target instanceof Node &&
        menu.panelProps.ref.current?.contains(event.target)
      )
        return;

      if (menu.triggerProps.ref.current) positionPanel(menu.triggerProps.ref.current);
    };

    const dismissWithEscape = (event: KeyboardEvent) => {
      // A disabled/removed action can temporarily leave focus on the document.
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        !menu.panelProps.ref.current?.matches(':popover-open')
      )
        return;

      event.preventDefault();
      menu.panelProps.ref.current.hidePopover();
      menu.triggerProps.ref.current?.focus({ preventScroll: true });
    };

    window.addEventListener('keydown', dismissWithEscape);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);

    return () => {
      window.removeEventListener('keydown', dismissWithEscape);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [menuOpen]);

  function focusActiveView() {
    // Read/decline actions can remove the focused row control.
    requestAnimationFrame(() => {
      menu.panelProps.ref.current
        ?.querySelector<HTMLButtonElement>('.wu-inbox-tabs button[aria-pressed="true"]')
        ?.focus({ preventScroll: true });
    });
  }

  function chooseView(onlyUnread: boolean) {
    if (busy || unreadOnly === onlyUnread) return;

    setUnreadOnly(onlyUnread);
    void refresh(undefined, 1, onlyUnread);
  }

  function openRelated(event: MouseEvent<HTMLAnchorElement>, update: Update) {
    if (update.readAt || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    event.preventDefault();

    const href = event.currentTarget.href;

    void request('/' + update.id + '/read', 'PATCH')
      .finally(() => location.assign(href))
      .catch(() => {});
  }

  return (
    <>
      <IconButton
        {...menu.triggerProps}
        ref={(node) => {
          menu.triggerProps.ref.current = node;

          if (typeof triggerRef === 'function') triggerRef(node);
          else if (triggerRef) triggerRef.current = node;
        }}
        type="button"
        className="wu-inbox-trigger"
        aria-label={
          showBadge && count ? `Notifications, ${count} unread` : i18nText('Notifications')
        }
        popoverTarget={id}
      >
        <Bell size={18} />
        {showBadge && !!count && <span aria-hidden="true">{count > 99 ? '99+' : count}</span>}
      </IconButton>
      <section
        {...menu.panelProps}
        id={id}
        popover="auto"
        className="wu-inbox wu-inbox--compact"
        aria-label={i18nText('Notifications')}
        style={{
          left: panelPosition.left,
          top: panelPosition.top,
          maxHeight: panelPosition.maxHeight,
          right: 'auto',
          bottom: 'auto',
        }}
      >
        <header className="wu-inbox-header">
          <h2>{i18nText('Notifications')}</h2>
          <button
            className="wu-text-button"
            type="button"
            disabled={busy || !count}
            onClick={() => void refresh('all')}
          >
            {i18nText('Mark all as read')}{' '}
          </button>
        </header>
        <div className="wu-inbox-navigation">
          <div className="wu-inbox-tabs" role="group" aria-label={i18nText('Notification view')}>
            <button
              type="button"
              aria-pressed={!unreadOnly}
              disabled={busy}
              onClick={() => chooseView(false)}
            >
              {i18nText('All')}{' '}
            </button>
            <button
              type="button"
              aria-pressed={unreadOnly}
              disabled={busy}
              onClick={() => chooseView(true)}
            >
              {i18nText('Unread')}{' '}
              {!category && count > 0 && (
                <span className="wu-inbox-tab-count">{count > 99 ? '99+' : count}</span>
              )}
            </button>
          </div>
          <IconButton
            aria-label={i18nText('Notification preferences')}
            aria-expanded={showPreferences}
            aria-controls={id + '-preferences'}
            onClick={() => {
              setShowPreferences(!showPreferences);

              if (!showPreferences && !preferences) void loadPreferences();
            }}
          >
            <Icon icon={Settings2} />
          </IconButton>
        </div>
        <div className="wu-inbox-scroll" aria-busy={busy}>
          {showPreferences && (
            <section
              id={id + '-preferences'}
              className="wu-inbox-options"
              aria-label={i18nText('Notification preferences and filters')}
            >
              <fieldset className="wu-inbox-preferences" disabled={preferenceBusy}>
                <legend>{i18nText('Notify me about')}</legend>
                {preferenceBusy && !preferences && (
                  <p role="status">{i18nText('Loading preferences…')}</p>
                )}
                {preferenceError && (
                  <p>
                    {i18nError(preferenceError)}{' '}
                    {!preferences && (
                      <button
                        className="wu-text-button"
                        type="button"
                        onClick={() => void loadPreferences()}
                      >
                        {i18nText('Retry')}{' '}
                      </button>
                    )}
                  </p>
                )}
                {preferences &&
                  (Object.keys(preferenceLabels) as (keyof Preferences)[]).map((key) => (
                    <label className="wu-check-row" key={key}>
                      <Checkbox
                        checked={preferences[key]}
                        onChange={(event) => void savePreference(key, event.currentTarget.checked)}
                      />
                      {i18nLabel(preferenceLabels[key])}
                    </label>
                  ))}
              </fieldset>
              <label className="wu-inbox-category">
                {i18nText('Category')}{' '}
                <Select
                  aria-label={i18nText('Notification category')}
                  value={category}
                  disabled={busy}
                  onChange={(event) => {
                    const value = event.currentTarget.value;

                    setCategory(value);
                    void refresh(undefined, 1, unreadOnly, value);
                  }}
                >
                  <option value="">{i18nText('All categories')}</option>
                  {Object.entries(categoryLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </label>
            </section>
          )}
          {!showPreferences && category && (
            <div className="wu-inbox-filter-summary">
              <span>{i18nLabel(categoryLabels[category])}</span>
              <button
                className="wu-text-button"
                type="button"
                disabled={busy}
                onClick={() => {
                  setCategory('');
                  void refresh(undefined, 1, unreadOnly, '');
                }}
              >
                {i18nText('Clear filter')}{' '}
              </button>
            </div>
          )}
          {error && (
            <div className="wu-inbox-feedback">
              {i18nError(error)}{' '}
              <button className="wu-text-button" type="button" onClick={() => void refresh()}>
                {i18nText('Try again')}{' '}
              </button>
            </div>
          )}
          {busy && !updates.length && (
            <p className="wu-inbox-feedback" role="status">
              {i18nText('Loading notifications…')}{' '}
            </p>
          )}
          {!busy && !error && !visible.length && (
            <IllustratedEmptyState
              compact
              kind="notifications"
              title={
                unreadOnly
                  ? i18nText('You’re all caught up')
                  : category
                    ? i18nText('No matching notifications')
                    : i18nText('No notifications yet')
              }
              detail={
                unreadOnly
                  ? i18nText('New unread notifications will appear here.')
                  : i18nText('Workspace updates and invitations will appear here.')
              }
            />
          )}
          {visible.length > 0 && (
            <ul
              className="wu-inbox-list"
              aria-label={
                unreadOnly ? i18nText('Unread notifications') : i18nText('All notifications')
              }
            >
              {visible.map((update) => {
                const isInvitation = update.type === 'WORKSPACE_INVITATION';
                const isPending = isInvitation && update.invitationStatus === 'PENDING';
                const link = relatedLink(update);
                const visual = notificationVisuals[update.type] ?? {
                  icon: Bell,
                  tone: 'violet',
                  get label() {
                    return i18nText('Notification');
                  },
                };
                const displayMessage = language === 'en' ? update.message : visual.label;
                const content = (
                  <>
                    <p title={displayMessage}>{displayMessage}</p>
                    <span className="wu-inbox-row-meta">
                      <time
                        dateTime={update.createdAt}
                        title={new Date(update.createdAt).toLocaleString(getLocale())}
                      >
                        {relativeTime(update.createdAt)}
                      </time>
                      <span aria-hidden="true">·</span>
                      <span>{visual.label}</span>
                    </span>
                  </>
                );

                return (
                  <li key={update.id} className="wu-inbox-row" data-unread={!update.readAt}>
                    <div className="wu-inbox-row-content">
                      <span
                        className="wu-inbox-category-icon"
                        data-tone={visual.tone}
                        aria-hidden="true"
                      >
                        <Icon icon={visual.icon} size={18} />
                      </span>
                      <div className="wu-inbox-row-copy">
                        {link ? (
                          <a
                            className="wu-inbox-row-link"
                            href={link}
                            onClick={(event) => openRelated(event, update)}
                          >
                            {content}
                          </a>
                        ) : (
                          <div>{content}</div>
                        )}
                        {isInvitation && !isPending && (
                          <p className="wu-inbox-invitation-status">
                            {i18nLabel(
                              invitationLabels[update.invitationStatus ?? 'UNAVAILABLE'],
                            ) ?? invitationLabels.UNAVAILABLE}
                          </p>
                        )}
                      </div>
                      {!update.readAt && (
                        <div className="wu-inbox-row-trailing">
                          <IconButton
                            className="wu-inbox-mark-read"
                            aria-label={i18nText('Mark as read:') + ' ' + update.message}
                            title={i18nText('Mark as read')}
                            disabled={busy}
                            onClick={() => void refresh(update.id)}
                          >
                            <Icon icon={Check} size={15} />
                          </IconButton>
                          <span className="wu-inbox-unread-dot">
                            <span className="wu-visually-hidden">{i18nText('Unread')}</span>
                          </span>
                        </div>
                      )}
                    </div>
                    {isPending && (
                      <div className="wu-inbox-row-actions">
                        <Button
                          variant="primary"
                          disabled={busy}
                          onClick={() => void respond(update, 'accept')}
                        >
                          {i18nText('Accept')}{' '}
                        </Button>
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void respond(update, 'reject')}
                        >
                          {i18nText('Decline')}{' '}
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {more && (
          <footer className="wu-inbox-footer">
            <button
              className="wu-text-button"
              type="button"
              disabled={busy}
              onClick={() => void refresh(undefined, page + 1)}
            >
              {busy ? i18nText('Loading…') : i18nText('Load more notifications')}
            </button>
          </footer>
        )}
      </section>
    </>
  );
}
