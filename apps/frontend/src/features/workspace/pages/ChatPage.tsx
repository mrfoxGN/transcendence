import { safeExternalUrl, safeImageUrl } from '../../../shared/security/safe-url';
import { SafeExternalLink } from '../../../shared/security/SafeExternalLink';
import { MemberProfileButton, MemberProfileDrawer } from '../MemberProfileDrawer';
import { useFeedbackToast } from '../../../shared/notifications/ToastProvider';
import { useChatPortraits } from '../useChatPortraits';
import { FriendshipsDrawer } from './FriendshipsDrawer';
import { i18nError, i18nLabel, i18nText } from '../../../shared/i18n/ui';
import { Button, IconButton, Input, Textarea } from '../../../shared/ui';
import { getLocale } from '../../../shared/i18n/locale';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import {
  ArrowLeft,
  ArrowUp,
  ChevronRight,
  ExternalLink,
  Info,
  Link as LinkIcon,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Reply,
  Search,
  SquarePen,
  UsersRound,
  X,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { IllustratedEmptyState } from '../../../shared/illustrations/EmptyIllustration';
import { Avatar, IconTile, Panel } from '../components';
import type { ServerMessage, useWorkspaceChat } from '../workspace-chat';
import { workspaceIcons } from '../workspace-icons';
import type { Member } from '../workspace-tasks';
import { Drawer } from '../WorkspaceControls';
import './chat.css';

type Draft = { text: string; requestId?: string; reply?: { id: string; preview: string } };

type ChatPageProps = {
  token: string;
  workspaceId: string;
  workspaceName: string;
  chat: ReturnType<typeof useWorkspaceChat>;
  selected: string;
  setSelected: (id: string) => void;
  profileId: string;
  profileName: string;
  roster: Member[];
  workspaceArchived?: boolean;
};

const clock = {
  format: (date: Date) =>
    new Intl.DateTimeFormat(getLocale(), { hour: 'numeric', minute: '2-digit' }).format(date),
};
const calendar = {
  format: (date: Date) =>
    new Intl.DateTimeFormat(getLocale(), { month: 'short', day: 'numeric' }).format(date),
};
const filters = ['All', 'Unread'] as const;
const sections = ['Details', 'Members', 'Links'] as const;

function dayLabel(date: Date) {
  const today = new Date();

  if (date.toDateString() === today.toDateString()) return i18nText('Today');

  today.setDate(today.getDate() - 1);

  return date.toDateString() === today.toDateString() ? 'Yesterday' : calendar.format(date);
}

function Portrait({ name, small, url }: { name: string; small?: boolean; url?: string | null }) {
  useLanguage();

  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  return (
    <span className={`wu-chat-portrait${small ? ' is-small' : ''}`} aria-hidden="true">
      <Avatar initials={initials} tone="violet" small={small} preview={false} />
      {safeImageUrl(url) && (
        <img
          key={url}
          src={safeImageUrl(url)}
          alt=""
          onError={(event) => {
            event.currentTarget.style.display = 'none';
          }}
        />
      )}
    </span>
  );
}

export function ChatPage({
  token,
  workspaceId,
  workspaceName,
  chat,
  selected,
  setSelected,
  profileId,
  profileName,
  roster,
  workspaceArchived = false,
}: ChatPageProps) {
  useLanguage();

  const [profileMemberId, setProfileMemberId] = useState<string>();
  const profileMember = roster.find((member) => member.userId === profileMemberId);
  const [touchReply, setTouchReply] = useState<string>();
  const replyPress = useRef<
    { timer: ReturnType<typeof setTimeout>; x: number; y: number } | undefined
  >(undefined);

  function cancelReplyPress() {
    if (replyPress.current) clearTimeout(replyPress.current.timer);
    replyPress.current = undefined;
  }

  useEffect(() => {
    setTouchReply(undefined);
    const dismiss = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.wu-chat-reply')) {
        setTouchReply(undefined);
      }
    };
    document.addEventListener('pointerdown', dismiss);
    return () => {
      cancelReplyPress();
      document.removeEventListener('pointerdown', dismiss);
    };
  }, [selected]);

  const [sending, setSending] = useState(false);
  const [sendErrors, setSendErrors] = useState<Record<string, string>>({});
  const [conversationError, setConversationError] = useState('');

  useFeedbackToast(conversationError);
  useFeedbackToast(sendErrors[selected]);

  const view = useRef<
    { thread: string; atLatest: boolean; anchor?: { id: string; offset: number } } | undefined
  >(undefined);
  const [showJump, setShowJump] = useState(false);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchedTerm, setSearchedTerm] = useState('');
  const [results, setResults] = useState<ServerMessage[]>([]);
  const [searchPage, setSearchPage] = useState(0);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  useFeedbackToast(searchError);

  const [hasMoreResults, setHasMoreResults] = useState(false);
  const searchRequest = useRef<AbortController | undefined>(undefined);

  useEffect(() => () => searchRequest.current?.abort(), [selected]);

  const [filter, setFilter] = useState<(typeof filters)[number]>('All');
  const [section, setSection] = useState<(typeof sections)[number]>('Details');
  const draftKey = `devup:chat-drafts:${profileId}:${workspaceId}`;
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(draftKey) ?? '{}') ?? {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem(draftKey, JSON.stringify(drafts));
    } catch {
      /* Drafts remain available while this view is open. */
    }
  }, [draftKey, drafts]);

  const [drawer, setDrawer] = useState<'details' | 'new' | 'people'>();
  const [peopleView, setPeopleView] = useState<'friends' | 'received'>('friends');

  useEffect(() => {
    const open = () => {
      setPeopleView('received');
      setDrawer('people');
    };

    if (window.location.hash === '#people-received') open();

    window.addEventListener('devup:open-people', open);

    return () => window.removeEventListener('devup:open-people', open);
  }, []);

  const [showList, setShowList] = useState(false);
  const [detailsCollapsed, setDetailsCollapsed] = useState(true);
  const messageList = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const portraitUrl = useChatPortraits(
    token,
    workspaceId,
    roster,
    chat.conversations.map((conversation) => conversation.otherUserId),
  );

  const teammateName = (id: string | null) =>
    roster.find((member) => member.userId === id)?.username ??
    chat.conversations.find((item) => item.otherUserId === id)?.otherUsername ??
    'DevUP member';

  const threads = [
    {
      id: 'team',
      title: workspaceName,
      member: undefined,
      lastMessageAt: null,
      unreadCount: chat.workspaceUnread,
    },
    ...chat.conversations.map((item) => ({
      ...item,
      title: teammateName(item.otherUserId),
      member: teammateName(item.otherUserId),
    })),
  ].map((item) => ({
    ...item,
    unread: item.id === selected ? 0 : (item.unreadCount ?? 0),
    messages: (chat.messages[item.id] ?? []).map((message) => ({
      id: message.id,
      senderId: message.senderId,
      text: message.content,
      sentAt: message.createdAt,
      reply: message.reply
        ? { ...message.reply, preview: message.reply.preview.slice(0, 100) }
        : undefined,
      own: message.senderId === profileId,
      author: teammateName(message.senderId),
    })),
  }));
  const thread = threads.find((item) => item.id === selected) ?? {
    id: selected,
    title: 'Direct message',
    member: 'DevUP member',
    unread: 0,
    messages: [],
  };
  const readOnly = workspaceArchived && thread.id === 'team';
  const isDirect = thread.id !== 'team';
  const draft = drafts[thread.id] ?? { text: '' };
  const sendError = sendErrors[thread.id];
  const canSend = !!draft.text.trim();
  const teammates = roster.filter((member) => member.userId !== profileId);
  const direct = chat.conversations.find((item) => item.id === thread.id);
  const otherMember =
    isDirect && thread.member && !teammates.some((person) => person.userId === direct?.otherUserId)
      ? [{ id: direct?.otherUserId ?? 'other', name: thread.member, role: 'Member' }]
      : [];
  const members = [
    { id: profileId, name: profileName, role: 'You' },
    ...teammates
      .filter((person) => !thread.member || person.userId === direct?.otherUserId)
      .map((person) => ({
        id: person.userId,
        name: person.username,
        role: person.isOwner ? 'Workspace owner' : 'Member',
      })),
    ...otherMember,
  ];
  const links = [
    ...new Set(
      thread.messages.flatMap((message) => message.text.match(/https?:\/\/[^\s<>"']+/g) ?? []),
    ),
  ].filter((link) => Boolean(safeExternalUrl(link)));
  const unreadCount = threads.filter((item) => item.unread > 0).length;
  const search = query.trim().toLowerCase();
  const visibleThreads = threads.filter(
    (item) =>
      (filter !== 'Unread' || item.unread > 0) &&
      (!search || item.title.toLowerCase().includes(search)),
  );

  function recordPosition() {
    const list = messageList.current;

    if (!list) return;

    const top = list.getBoundingClientRect().top;
    const atLatest = list.scrollHeight - list.clientHeight - list.scrollTop < 40;
    const firstVisible = atLatest
      ? undefined
      : Array.from(list.querySelectorAll<HTMLElement>('[data-message-id]')).find(
          (row) => row.getBoundingClientRect().bottom > top,
        );

    view.current = {
      thread: thread.id,
      atLatest,
      anchor: firstVisible?.dataset.messageId
        ? {
            id: firstVisible.dataset.messageId,
            offset: firstVisible.getBoundingClientRect().top - top,
          }
        : undefined,
    };
    setShowJump(!atLatest);
  }

  useLayoutEffect(() => {
    const list = messageList.current;

    if (!list) return;

    const previous = view.current;

    if (!previous || previous.thread !== thread.id || previous.atLatest) {
      list.scrollTop = list.scrollHeight;
    } else if (previous.anchor) {
      const row = list.querySelector<HTMLElement>(
        `[data-message-id="${CSS.escape(previous.anchor.id)}"]`,
      );

      if (row)
        list.scrollTop +=
          row.getBoundingClientRect().top -
          list.getBoundingClientRect().top -
          previous.anchor.offset;
    }

    recordPosition();
  });

  useEffect(() => {
    const input = composer.current;

    if (!input) return;

    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 120) + 'px';
  }, [draft.text, thread.id]);

  async function searchHistory(page = 1) {
    const term = page === 1 ? searchTerm.trim() : searchedTerm;

    if (!term) return;

    searchRequest.current?.abort();

    const controller = new AbortController();

    searchRequest.current = controller;
    setSearching(true);
    setSearchError('');

    if (page === 1) {
      setResults([]);
      setSearchPage(0);
      setHasMoreResults(false);
      setSearchedTerm(term);
    }

    try {
      const matches = await chat.search(thread.id, term, page, controller.signal);

      if (controller.signal.aborted) return;

      setResults((current) =>
        page === 1
          ? matches
          : [...new Map([...current, ...matches].map((item) => [item.id, item])).values()],
      );
      setSearchPage(page);
      setHasMoreResults(matches.length === 25);
    } catch {
      if (!controller.signal.aborted)
        setSearchError('Could not search this conversation. Try again.');
    } finally {
      if (!controller.signal.aborted) setSearching(false);
    }
  }

  function selectThread(id: string) {
    searchRequest.current?.abort();
    setSearching(false);
    setSearchOpen(false);
    setResults([]);
    setSearchTerm('');
    setSearchedTerm('');
    setSearchPage(0);
    setHasMoreResults(false);
    setSearchError('');
    setSelected(id);
    setSection('Details');
    setShowList(false);

    const url = new URL(location.href);

    url.searchParams.delete('attachment');
    url.hash = id === 'team' ? '' : 'dm-' + id;
    history.replaceState(history.state, '', url);
  }

  async function startConversation(userId: string, username?: string) {
    if (sending) return;

    setSending(true);
    setConversationError('');

    try {
      const id = await chat.openConversation(userId, username);

      setFilter('All');
      setQuery('');
      selectThread(id);
      setDrawer(undefined);
    } catch (error) {
      setConversationError(
        error instanceof Error ? error.message : 'Could not open the conversation.',
      );
    } finally {
      setSending(false);
    }
  }

  async function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const body = draft.text.trim();

    if (!canSend || sending) return;

    setSending(true);
    setSendErrors((current) => ({ ...current, [thread.id]: '' }));

    try {
      const requestId = draft.requestId ?? crypto.randomUUID();

      setDrafts((current) => ({ ...current, [thread.id]: { ...draft, requestId } }));
      await chat.send(thread.id, body, requestId, draft.reply?.id);
      if (view.current?.thread === thread.id) view.current = { thread: thread.id, atLatest: true };
      setDrafts((current) =>
        current[thread.id]?.requestId === requestId
          ? { ...current, [thread.id]: { text: '' } }
          : current,
      );
      composer.current?.focus();
    } catch (error) {
      setSendErrors((current) => ({
        ...current,
        [thread.id]: error instanceof Error ? error.message : 'Could not send the message.',
      }));
    } finally {
      setSending(false);
    }
  }

  const details = (
    <>
      <div className="wu-chat-identity">
        {thread.member ? (
          <MemberProfileButton
            member={roster.find((person) => person.userId === direct?.otherUserId)}
            onSelect={setProfileMemberId}
          >
            <Portrait name={thread.member} url={portraitUrl(direct?.otherUserId)} />
          </MemberProfileButton>
        ) : (
          <IconTile tone="violet">
            <workspaceIcons.team size={22} />
          </IconTile>
        )}
        <h3>{thread.title}</h3>
        <p>{isDirect ? i18nText('Direct conversation') : i18nText('Workspace conversation')}</p>
      </div>
      <div className="wu-chat-tabs" role="group" aria-label={i18nText('Conversation details')}>
        {sections.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={section === item}
            onClick={() => setSection(item)}
          >
            {i18nLabel(item)}
          </button>
        ))}
      </div>
      {section === 'Details' && (
        <section className="wu-chat-description">
          <h3>{i18nText('Description')}</h3>
          <p>
            {thread.member
              ? i18nText('Private conversation with ') + thread.member + '.'
              : i18nText('Share project updates, ask questions, and keep the team in the loop.')}
          </p>
        </section>
      )}
      {(section === 'Details' || section === 'Members') && (
        <section>
          <h3>
            {i18nText('Members (')}
            {members.length})
          </h3>
          <ul className="wu-chat-members">
            {members.map((member) => (
              <li key={member.id}>
                <MemberProfileButton
                  member={roster.find((person) => person.userId === member.id)}
                  onSelect={setProfileMemberId}
                >
                  <Portrait name={member.name} url={portraitUrl(member.id)} small />
                </MemberProfileButton>
                <span>
                  <MemberProfileButton
                    member={roster.find((person) => person.userId === member.id)}
                    onSelect={setProfileMemberId}
                  >
                    <strong>{member.name}</strong>
                  </MemberProfileButton>
                  <small>{i18nLabel(member.role)}</small>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {section === 'Links' && (
        <section>
          <h3>{i18nText('Links in loaded messages')}</h3>
          {links.length ? (
            <ul className="wu-chat-links">
              {links.map((link) => {
                const address = new URL(link);

                return (
                  <li key={link}>
                    <SafeExternalLink href={link} target="_blank" className="wu-chat-link-row">
                      <span className="wu-chat-link-icon">
                        <LinkIcon size={17} aria-hidden="true" />
                      </span>
                      <span>
                        <strong>{address.hostname}</strong>
                        <small>{address.pathname + address.search + address.hash}</small>
                      </span>
                      <ExternalLink size={14} aria-hidden="true" />
                      <span className="wu-sr-only"> {i18nText('(opens in a new tab)')}</span>
                    </SafeExternalLink>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>{i18nText('No links in the loaded messages.')}</p>
          )}
        </section>
      )}
    </>
  );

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
          onMessage={
            workspaceArchived
              ? undefined
              : async (person) => {
                  const id = await chat.openConversation(person.userId, person.username);
                  setFilter('All');
                  setQuery('');
                  selectThread(id);
                }
          }
        />
      )}
      {drawer === 'people' && (
        <FriendshipsDrawer
          token={token}
          profileId={profileId}
          roster={roster}
          initialView={peopleView}
          onClose={() => {
            setDrawer(undefined);

            if (window.location.hash === '#people-received') {
              const url = new URL(window.location.href);

              url.hash = '';
              history.replaceState(history.state, '', url);
            }
          }}
          onMessage={async (person) => {
            const id = await chat.openConversation(person.id, person.username);

            setFilter('All');
            setQuery('');
            selectThread(id);
            setDrawer(undefined);
          }}
        />
      )}
      <div
        className={`wu-chat-layout${showList ? ' is-list-open' : ''}${detailsCollapsed ? ' is-details-collapsed' : ''}`}
      >
        <Panel className="wu-conversation-panel">
          <div className="wu-chat-list-heading">
            <h2>{i18nText('Messages')}</h2>
            <span>
              {threads.length}{' '}
              {threads.length === 1 ? i18nText('conversation') : i18nText('conversations')}
            </span>
          </div>
          <div className="wu-chat-search-row">
            <IconButton
              type="button"
              className="wu-chat-list-close"
              aria-label={i18nText('Hide conversations')}
              title={i18nText('Hide conversations')}
              onClick={() => setShowList(false)}
            >
              <ArrowLeft size={19} />
            </IconButton>
            <label className="wu-chat-search">
              <Search size={17} aria-hidden="true" />
              <Input
                type="search"
                aria-label={i18nText('Search conversations')}
                placeholder={i18nText('Search conversations')}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          </div>
          <div className="wu-chat-tabs" role="group" aria-label={i18nText('Filter conversations')}>
            {filters.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={filter === item}
                onClick={() => setFilter(item)}
              >
                {i18nLabel(item)}
                {item === 'Unread' && !!unreadCount && <span>{unreadCount}</span>}
              </button>
            ))}
          </div>
          <div
            className="wu-chat-conversations"
            aria-label={i18nText('Conversations')}
            tabIndex={0}
          >
            {visibleThreads.map((item) => {
              const latest = item.messages.at(-1);

              return (
                <div key={item.id}>
                  {(item.id === 'team' ||
                    visibleThreads.find((entry) => entry.id !== 'team')?.id === item.id) && (
                    <p className="wu-chat-group-label">
                      {item.id === 'team' ? i18nText('Workspace') : i18nText('Direct messages')}
                    </p>
                  )}
                  <button
                    type="button"
                    key={item.id}
                    className={`wu-conversation${item.unread ? ' has-unread' : ''}`}
                    aria-current={item.id === thread.id ? 'true' : undefined}
                    onClick={() => selectThread(item.id)}
                  >
                    {item.member ? (
                      <Portrait
                        name={item.member}
                        url={portraitUrl(
                          chat.conversations.find((conversation) => conversation.id === item.id)
                            ?.otherUserId,
                        )}
                      />
                    ) : (
                      <IconTile>
                        <workspaceIcons.team size={18} />
                      </IconTile>
                    )}
                    <span className="wu-conversation-copy">
                      <strong>{item.title}</strong>
                      <small>
                        {latest
                          ? (latest.own
                              ? 'You: '
                              : !item.member
                                ? latest.author.split(' ')[0] + ': '
                                : '') + latest.text
                          : item.lastMessageAt
                            ? i18nText('Open conversation')
                            : i18nText('No messages yet')}
                      </small>
                    </span>
                    <span className="wu-conversation-meta">
                      {(latest?.sentAt || item.lastMessageAt) && (
                        <time dateTime={latest?.sentAt ?? item.lastMessageAt ?? undefined}>
                          {new Date(latest?.sentAt ?? item.lastMessageAt!).toDateString() ===
                          new Date().toDateString()
                            ? clock.format(new Date(latest?.sentAt ?? item.lastMessageAt!))
                            : calendar.format(new Date(latest?.sentAt ?? item.lastMessageAt!))}
                        </time>
                      )}
                      {!!item.unread && (
                        <span
                          className="wu-chat-unread"
                          aria-label={item.unread + i18nText('unread')}
                        >
                          {item.unread}
                        </span>
                      )}
                    </span>
                  </button>
                </div>
              );
            })}
            {!visibleThreads.length && (
              <p className="wu-chat-empty">
                {search
                  ? i18nText('No conversations match your search.')
                  : i18nText('No ') + filter.toLowerCase() + i18nText(' conversations.')}
              </p>
            )}
          </div>
          <footer className="wu-chat-list-footer">
            <Button
              type="button"
              onClick={() => {
                setPeopleView('friends');
                setDrawer('people');
              }}
            >
              <UsersRound size={17} />
              {i18nText('People')}
            </Button>
            <Button variant="primary" type="button" onClick={() => setDrawer('new')}>
              <SquarePen size={17} />
              {i18nText('New message')}{' '}
            </Button>
          </footer>
        </Panel>

        <Panel className="wu-chat-thread">
          <header className="wu-chat-thread-head">
            <IconButton
              type="button"
              className="wu-chat-back"
              aria-label={i18nText('Show conversations')}
              onClick={() => setShowList(true)}
            >
              <PanelLeftOpen size={19} />
            </IconButton>
            {thread.member ? (
              <MemberProfileButton
                member={roster.find((person) => person.userId === direct?.otherUserId)}
                onSelect={setProfileMemberId}
              >
                <Portrait name={thread.member} url={portraitUrl(direct?.otherUserId)} />
              </MemberProfileButton>
            ) : (
              <IconTile>
                <workspaceIcons.team size={18} />
              </IconTile>
            )}
            <div className="wu-chat-heading">
              <h2>
                <MemberProfileButton
                  member={roster.find((person) => person.userId === direct?.otherUserId)}
                  onSelect={setProfileMemberId}
                >
                  {thread.title}
                </MemberProfileButton>
              </h2>
              <p>
                {thread.member
                  ? i18nText('Direct message')
                  : members.length + i18nText(' members · General discussion')}
              </p>
            </div>
            <IconButton
              type="button"
              className="wu-chat-search-toggle"
              aria-label={i18nText('Search loaded messages')}
              title={
                searchOpen ? i18nText('Close message search') : i18nText('Search loaded messages')
              }
              aria-controls="chat-message-search"
              aria-expanded={searchOpen}
              onClick={() => setSearchOpen((value) => !value)}
            >
              {searchOpen ? <X size={18} /> : <Search size={18} />}
            </IconButton>
            <IconButton
              type="button"
              className="wu-chat-details-toggle"
              aria-label={detailsCollapsed ? i18nText('Show details') : i18nText('Hide details')}
              title={detailsCollapsed ? i18nText('Show details') : i18nText('Hide details')}
              aria-controls="chat-details"
              aria-expanded={!detailsCollapsed}
              onClick={() => setDetailsCollapsed((value) => !value)}
            >
              {detailsCollapsed ? (
                <PanelRightOpen size={17} aria-hidden="true" />
              ) : (
                <PanelRightClose size={17} aria-hidden="true" />
              )}
            </IconButton>
            <IconButton
              type="button"
              className="wu-chat-info"
              aria-label={i18nText('Show conversation details')}
              title={i18nText('Show conversation details')}
              onClick={() => setDrawer('details')}
            >
              <Info size={19} />
            </IconButton>
          </header>
          {searchOpen && (
            <section
              id="chat-message-search"
              className="wu-chat-search-results"
              aria-label={i18nText('Search conversation')}
            >
              <p className="wu-chat-search-hint">
                {i18nText(
                  'Search messages loaded in this conversation. Load older messages to include more history.',
                )}{' '}
              </p>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void searchHistory();
                }}
              >
                <Input
                  type="search"
                  aria-label={i18nText('Search this conversation')}
                  placeholder={i18nText('Search this conversation…')}
                  autoFocus
                  value={searchTerm}
                  maxLength={200}
                  onChange={(event) => setSearchTerm(event.target.value)}
                />
                <button
                  className="wu-text-button"
                  type="submit"
                  disabled={searching || !searchTerm.trim()}
                >
                  {i18nText('Search')}{' '}
                </button>
              </form>
              {searching && <p role="status">{i18nText('Searching…')}</p>}
              {searchError && <p>{i18nError(searchError)}</p>}
              {!searching && searchPage > 0 && !results.length && (
                <IllustratedEmptyState
                  compact
                  kind="search"
                  title={i18nText('No matching messages')}
                  detail={i18nText('Try a different word or phrase.')}
                />
              )}
              {results.map((message) => (
                <article key={message.id}>
                  <strong>
                    {message.senderId === profileId
                      ? i18nText('You')
                      : teammateName(message.senderId)}
                  </strong>{' '}
                  <time dateTime={message.createdAt}>
                    {new Date(message.createdAt).toLocaleString(getLocale())}
                  </time>
                  {message.reply && <blockquote>{message.reply.preview.slice(0, 100)}</blockquote>}
                  {message.content && <p>{message.content}</p>}
                  {!readOnly && (
                    <button
                      className="wu-text-button"
                      type="button"
                      disabled={sending}
                      onClick={() => {
                        const preview = (message.content || 'Message').slice(0, 100);

                        setDrafts((current) => ({
                          ...current,
                          [thread.id]: {
                            ...draft,
                            requestId: undefined,
                            reply: { id: message.id, preview },
                          },
                        }));
                        composer.current?.focus();
                      }}
                    >
                      {i18nText('Reply')}{' '}
                    </button>
                  )}
                </article>
              ))}
              {hasMoreResults && (
                <button
                  className="wu-text-button"
                  type="button"
                  disabled={searching}
                  onClick={() => void searchHistory(searchPage + 1)}
                >
                  {i18nText('More results')}{' '}
                </button>
              )}
            </section>
          )}
          {chat.connection !== 'connected' && (
            <div className="wu-chat-connection">
              <span role="status">
                {chat.connection === 'connecting'
                  ? i18nText('Connecting to chat…')
                  : i18nText('Reconnecting to chat…')}
              </span>
              {chat.connection === 'reconnecting' && (
                <button className="wu-text-button" type="button" onClick={chat.reconnect}>
                  {i18nText('Retry connection')}{' '}
                </button>
              )}
            </div>
          )}
          {chat.backgroundError && (
            <div className="wu-chat-connection" role="status">
              <span>
                {chat.backgroundError === 'Could not load messages.'
                  ? i18nText('Could not refresh messages. Your conversation is still available.')
                  : i18nError(chat.backgroundError)}
              </span>
              <button className="wu-text-button" type="button" onClick={chat.retry}>
                {i18nText('Try again')}
              </button>
            </div>
          )}
          <div
            ref={messageList}
            onScroll={recordPosition}
            className="wu-messages"
            role="log"
            aria-live={chat.loading || chat.loadingOlder ? 'off' : 'polite'}
            aria-relevant="additions text"
            aria-atomic="false"
            aria-label={thread.title + i18nText(' messages')}
            tabIndex={0}
          >
            {chat.loading && <p role="status">{i18nText('Loading messages…')}</p>}
            {chat.error && (
              <p role="alert">
                {i18nError(chat.error)}{' '}
                <button className="wu-text-button" type="button" onClick={chat.retry}>
                  {i18nText('Try again')}{' '}
                </button>
              </p>
            )}
            {chat.hasOlder && (
              <button
                className="wu-text-button"
                type="button"
                disabled={chat.loading || chat.loadingOlder}
                onClick={() => void chat.loadOlder()}
              >
                {chat.loadingOlder
                  ? i18nText('Loading older messages…')
                  : i18nText('Load older messages')}
              </button>
            )}
            {chat.loaded && !thread.messages.length && (
              <div className="wu-chat-empty-conversation">
                <IllustratedEmptyState
                  kind="messages"
                  title={thread.title}
                  detail={
                    readOnly
                      ? i18nText('No messages in this conversation.')
                      : isDirect
                        ? i18nText('Start with a hello or share an update.')
                        : i18nText(
                            'Your team conversation starts here. Share an update or ask a question.',
                          )
                  }
                />
              </div>
            )}
            {thread.messages.map((message, index) => {
              const date = new Date(message.sentAt);
              const newDay =
                index === 0 ||
                date.toDateString() !== new Date(thread.messages[index - 1].sentAt).toDateString();
              const previous = thread.messages[index - 1];
              const grouped =
                !newDay &&
                message.senderId !== null &&
                previous?.senderId === message.senderId &&
                date.getTime() - new Date(previous.sentAt).getTime() < 5 * 60 * 1000;

              return (
                <div key={message.id} data-message-id={message.id}>
                  {newDay && (
                    <div className="wu-chat-date">
                      <span>{dayLabel(date)}</span>
                    </div>
                  )}
                  <article
                    className={`wu-message${message.own ? ' is-own' : ''}${grouped ? ' is-grouped' : ''}`}
                    tabIndex={readOnly ? undefined : 0}
                    data-touch-reply={touchReply === message.id || undefined}
                    onPointerDown={(event) => {
                      if (
                        event.pointerType !== 'touch' ||
                        readOnly ||
                        (event.target instanceof Element && event.target.closest('button, a'))
                      )
                        return;
                      cancelReplyPress();
                      // A stationary hold reveals the action; dragging remains normal scrolling.
                      replyPress.current = {
                        x: event.clientX,
                        y: event.clientY,
                        timer: setTimeout(() => {
                          setTouchReply(message.id);
                          replyPress.current = undefined;
                        }, 450),
                      };
                    }}
                    onPointerMove={(event) => {
                      const press = replyPress.current;
                      if (
                        press &&
                        Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10
                      )
                        cancelReplyPress();
                    }}
                    onPointerUp={cancelReplyPress}
                    onPointerCancel={cancelReplyPress}
                    onContextMenu={(event) => {
                      if (window.matchMedia('(hover: none)').matches && !readOnly)
                        event.preventDefault();
                    }}
                  >
                    {grouped ? (
                      <span className="wu-chat-avatar-spacer" aria-hidden="true" />
                    ) : (
                      <MemberProfileButton
                        member={roster.find((person) => person.userId === message.senderId)}
                        onSelect={setProfileMemberId}
                      >
                        {' '}
                        <Portrait
                          name={message.own ? profileName : message.author}
                          url={portraitUrl(message.senderId)}
                          small
                        />
                      </MemberProfileButton>
                    )}
                    <div className="wu-message-content">
                      {!grouped && (
                        <div className="wu-message-meta">
                          <MemberProfileButton
                            member={roster.find((person) => person.userId === message.senderId)}
                            onSelect={setProfileMemberId}
                          >
                            <strong>{message.own ? i18nText('You') : message.author}</strong>
                          </MemberProfileButton>
                        </div>
                      )}
                      <div className="wu-message-bubble">
                        {message.reply && (
                          <blockquote className="wu-chat-quote">
                            <strong>
                              {message.reply.unavailable
                                ? i18nText('Original message')
                                : message.reply.senderId === profileId
                                  ? i18nText('You')
                                  : teammateName(message.reply.senderId)}
                            </strong>
                            <p>{message.reply.preview.slice(0, 100)}</p>
                          </blockquote>
                        )}
                        {message.text && <p>{message.text}</p>}
                        <time className="wu-message-time" dateTime={message.sentAt}>
                          {clock.format(date)}
                        </time>
                      </div>
                      {!readOnly && (
                        <button
                          className="wu-text-button wu-chat-reply"
                          aria-label={i18nText('Reply')}
                          type="button"
                          disabled={sending}
                          onClick={() => {
                            const preview = (message.text || 'Message').slice(0, 100);

                            setDrafts((current) => ({
                              ...current,
                              [thread.id]: {
                                ...draft,
                                requestId: undefined,
                                reply: { id: message.id, preview },
                              },
                            }));
                            setTouchReply(undefined);
                            composer.current?.focus();
                          }}
                        >
                          <Reply size={14} /> <span>{i18nText('Reply')}</span>
                        </button>
                      )}
                    </div>
                  </article>
                </div>
              );
            })}
          </div>
          {showJump && (
            <button
              className="wu-text-button wu-chat-jump"
              type="button"
              onClick={() => {
                if (messageList.current)
                  messageList.current.scrollTop = messageList.current.scrollHeight;

                recordPosition();
              }}
            >
              {i18nText('Jump to latest')}{' '}
            </button>
          )}
          {readOnly ? (
            <p className="wu-chat-archive-note">
              {i18nText('Team chat is read-only while this workspace is archived.')}{' '}
            </p>
          ) : (
            <form className="wu-message-form" onSubmit={submitMessage}>
              {sendError && (
                <p>
                  {i18nError(sendError)}{' '}
                  <button className="wu-text-button" type="submit" disabled={sending || !canSend}>
                    {i18nText('Retry send')}{' '}
                  </button>
                </p>
              )}
              {draft.reply && (
                <div className="wu-chat-draft-chip">
                  <span>
                    {i18nText('Replying to')} {draft.reply.preview.slice(0, 100)}
                  </span>
                  <IconButton
                    type="button"
                    aria-label={i18nText('Remove reply')}
                    disabled={sending}
                    onClick={() =>
                      setDrafts((current) => ({ ...current, [thread.id]: { text: draft.text } }))
                    }
                  >
                    <X size={16} />
                  </IconButton>
                </div>
              )}
              <div className="wu-chat-composer">
                <Textarea
                  ref={composer}
                  rows={1}
                  aria-label={i18nText('Message')}
                  placeholder={
                    thread.id === 'team'
                      ? i18nText('Message the team…')
                      : `Message ${thread.title}…`
                  }
                  value={draft.text}
                  disabled={sending}
                  onChange={(event) =>
                    setDrafts((current) => ({
                      ...current,
                      [thread.id]: { text: event.target.value, reply: draft.reply },
                    }))
                  }
                  onKeyDown={(event) => {
                    if (
                      event.key === 'Enter' &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                />
                <Button
                  type="submit"
                  variant="primary"
                  className="wu-chat-square"
                  aria-label={i18nText('Send message')}
                  title={i18nText('Send message')}
                  disabled={sending || !canSend}
                >
                  <ArrowUp size={20} />
                </Button>
              </div>
              <p className="wu-chat-composer-hint">
                {i18nText('Enter to send')} <span>·</span>{' '}
                {i18nText('Shift + Enter for a new line')}{' '}
              </p>
            </form>
          )}
        </Panel>
        <section
          className="wu-panel wu-chat-details"
          id="chat-details"
          aria-label={i18nText('Conversation details')}
        >
          {details}
        </section>
      </div>
      {(drawer === 'details' || drawer === 'new') && (
        <Drawer
          title={drawer === 'details' ? i18nText('Conversation details') : i18nText('New message')}
          onClose={() => setDrawer(undefined)}
        >
          {drawer === 'details' && <div className="wu-chat-details-body">{details}</div>}
          {drawer === 'new' && (
            <div className="wu-chat-picker">
              {conversationError && <p>{i18nError(conversationError)}</p>}
              {!teammates.length && (
                <IllustratedEmptyState
                  compact
                  kind="team"
                  title={i18nText('No teammates yet')}
                  detail={i18nText(
                    'Invite someone from the Team page to start a direct conversation.',
                  )}
                />
              )}
              {teammates.map((person) => (
                <button
                  key={person.userId}
                  className="wu-conversation"
                  type="button"
                  disabled={sending}
                  onClick={() => void startConversation(person.userId, person.username)}
                >
                  <Portrait name={person.username} url={person.avatarUrl} />
                  <span className="wu-conversation-copy">
                    <strong>{person.username}</strong>
                  </span>
                  <ChevronRight size={16} />
                </button>
              ))}
            </div>
          )}
        </Drawer>
      )}
    </>
  );
}
