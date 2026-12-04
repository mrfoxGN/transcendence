import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { jsonRequest, workspaceRequest } from './workspace-api';

type Conversation = {
  id: string;
  otherUserId: string;
  lastMessageAt: string | null;
  otherUsername?: string;
  unreadCount?: number;
};

export type ServerMessage = {
  id: string;
  senderId: string | null;
  content: string;
  createdAt: string;
  workspaceId?: string;
  conversationId?: string;
  reply?: { id: string; senderId: string | null; preview: string; unavailable: boolean };
};

export type MessageNotice = {
  threadId: string;
  message: ServerMessage;
  count: number;
  workspaceId: string;
};

const pageSize = 30;

export function useWorkspaceChat(
  workspaceId: string,
  token: string | null,
  selected: string | null,
  profileId: string,
) {
  const [notices, setNotices] = useState<MessageNotice[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Record<string, ServerMessage[]>>({});
  const [workspaceUnread, setWorkspaceUnread] = useState(0);
  const [directUnread, setDirectUnread] = useState(0);
  const [unreadAttempt, setUnreadAttempt] = useState(0);
  const [pages, setPages] = useState<Record<string, number>>({});
  const [hasOlder, setHasOlder] = useState<Record<string, boolean>>({});
  const [connection, setConnection] = useState<'connecting' | 'connected' | 'reconnecting'>(
    'connecting',
  );
  const olderRequest = useRef<AbortController | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  // A successful empty response is loaded too. Socket arrivals alone do not
  // establish that the initial REST history has been fetched.
  const [loadedThreads, setLoadedThreads] = useState<Record<string, boolean>>({});
  const [threadErrors, setThreadErrors] = useState<Record<string, string>>({});
  const [conversationError, setConversationError] = useState('');
  const scope = JSON.stringify([workspaceId, profileId, token]);
  const scopeRef = useRef(scope);
  const [cacheScope, setCacheScope] = useState(scope);
  const pagesRef = useRef(pages);
  scopeRef.current = scope;
  pagesRef.current = pages;
  const isCurrentScope = () => scopeRef.current === scope;
  const currentCache = cacheScope === scope;
  const loaded = !!(currentCache && selected && loadedThreads[selected]);
  const threadError = currentCache && selected ? (threadErrors[selected] ?? '') : '';
  const loading = !!(token && selected && !loaded && !threadError);
  const error = loaded ? '' : threadError;

  useLayoutEffect(() => {
    scopeRef.current = scope;
    return () => {
      scopeRef.current = '';
    };
  }, [scope]);

  useLayoutEffect(() => {
    if (cacheScope === scope) return;

    // Never expose one account/workspace's cache while the next scope loads.
    olderRequest.current?.abort();
    olderRequest.current = null;
    setMessages({});
    setConversations([]);
    setLoadedThreads({});
    setThreadErrors({});
    setConversationError('');
    setPages({});
    setHasOlder({});
    setNotices([]);
    setWorkspaceUnread(0);
    setDirectUnread(0);
    setLoadingOlder(false);
    setCacheScope(scope);
  }, [scope, cacheScope]);
  const [attempt, setAttempt] = useState(0);
  const activeThread = useRef(selected);
  const socketRef = useRef<ReturnType<typeof io> | null>(null);
  const socketReady = useRef(false);

  activeThread.current = selected;

  const path = (id: string) =>
    id === 'team'
      ? 'workspaces/' + workspaceId + '/messages'
      : 'direct-conversations/' + id + '/messages';

  function merge(id: string, incoming: ServerMessage[]) {
    if (!isCurrentScope()) return;
    setMessages((current) => {
      // REST catch-up and live socket events can contain the same message.
      const byId = new Map((current[id] ?? []).map((message) => [message.id, message]));

      for (const message of incoming) byId.set(message.id, message);

      return {
        ...current,
        [id]: [...byId.values()].sort(
          (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
        ),
      };
    });
  }

  async function refreshConversations(signal?: AbortSignal) {
    const result: Conversation[] = await (
      await workspaceRequest('direct-conversations?limit=100', token, { signal })
    ).json();

    if (!signal?.aborted && isCurrentScope()) {
      setConversations(result);
      setConversationError('');
    }
  }

  function refreshUnread() {
    if (!isCurrentScope()) return;
    setUnreadAttempt((value) => value + 1);
  }

  function markRead(id: string, messageId?: string) {
    if (!isCurrentScope() || activeThread.current !== id || document.visibilityState !== 'visible')
      return;

    const isDirect = id !== 'team';

    if (isDirect) {
      setConversations((current) =>
        current.map((item) => (item.id === id ? { ...item, unreadCount: 0 } : item)),
      );
    }

    const readPath = isDirect
      ? 'direct-conversations/' + id + '/read'
      : path('team') + '/' + encodeURIComponent(messageId ?? '') + '/read';

    void workspaceRequest(readPath, token, { method: 'PATCH' })
      .finally(refreshUnread)
      .catch(() => {});
  }

  useEffect(() => {
    if (!token || !profileId) return;

    const controller = new AbortController();
    const options = { signal: controller.signal };

    void workspaceRequest(path('team') + '/unread-count', token, options)
      .then((response) => response.json() as Promise<{ count: number }>)
      .then(({ count }) => {
        if (!controller.signal.aborted && isCurrentScope()) setWorkspaceUnread(count);
      })
      .catch(() => {});
    void workspaceRequest('direct-conversations/unread-count', token, options)
      .then((response) => response.json() as Promise<{ count: number }>)
      .then(({ count }) => {
        if (!controller.signal.aborted && isCurrentScope()) setDirectUnread(count);
      })
      .catch(() => {});

    return () => controller.abort();
  }, [workspaceId, token, profileId, unreadAttempt]);

  useEffect(() => {
    if (!token || !selected) return;

    const controller = new AbortController();

    void refreshConversations(controller.signal).catch(() => {
      if (!controller.signal.aborted && isCurrentScope())
        setConversationError('Could not load direct conversations.');
    });

    return () => controller.abort();
  }, [workspaceId, token, profileId, selected, attempt, unreadAttempt]);

  useEffect(() => {
    if (!token || !selected) return;

    const controller = new AbortController();

    async function catchUp(id: string) {
      const items: ServerMessage[] = await (
        await workspaceRequest(path(id) + '?page=1&limit=' + pageSize, token, {
          signal: controller.signal,
        })
      ).json();

      if (controller.signal.aborted || !isCurrentScope()) return;

      merge(id, items);
      setLoadedThreads((current) => ({ ...current, [id]: true }));
      setThreadErrors((current) => ({ ...current, [id]: '' }));
      setPages((current) => ({ ...current, [id]: current[id] ?? 1 }));
      // Catch-up refreshes the newest page without resetting loaded history.
      if ((pagesRef.current[id] ?? 1) === 1)
        setHasOlder((current) => ({ ...current, [id]: items.length === pageSize }));

      const latest = items.at(-1);

      if (id === 'team') {
        if (latest) markRead(id, latest.id);
      } else {
        markRead(id);
      }
    }

    void catchUp(selected).catch(() => {
      if (!controller.signal.aborted && isCurrentScope())
        setThreadErrors((current) => ({ ...current, [selected]: 'Could not load messages.' }));
    });

    return () => controller.abort();
  }, [workspaceId, token, profileId, selected, attempt]);

  useEffect(() => {
    if (!token || !profileId) return;

    setConnection('connecting');
    setNotices([]);

    const seen = new Set<string>();
    const socket = io({ auth: { token }, autoConnect: false, upgrade: false });
    const connectTimer = window.setTimeout(() => socket.connect(), 0);

    const poll = () => {
      if (activeThread.current && document.visibilityState === 'visible')
        setAttempt((value) => value + 1);
    };

    socketRef.current = socket;

    function incoming(id: string, message: ServerMessage) {
      if (!isCurrentScope() || seen.has(message.id)) return;

      seen.add(message.id);

      if (seen.size > 500) seen.delete(seen.values().next().value!);

      merge(id, [message]);

      if (
        message.senderId !== profileId &&
        activeThread.current !== id &&
        document.visibilityState === 'visible'
      ) {
        setNotices((current) => {
          const existing = current.find((item) => item.threadId === id);
          const notice = { threadId: id, message, count: (existing?.count ?? 0) + 1, workspaceId };

          return [notice];
        });
      }

      if (id !== 'team') {
        setConversations((current) => {
          const target = current.find((item) => item.id === id);

          if (!target) return current;

          const isViewing = activeThread.current === id && document.visibilityState === 'visible';
          const updated = {
            ...target,
            lastMessageAt: message.createdAt,
            unreadCount: isViewing ? 0 : (target.unreadCount ?? 0) + 1,
          };

          return [updated, ...current.filter((item) => item.id !== id)];
        });
      }

      if (
        message.senderId !== profileId &&
        activeThread.current === id &&
        document.visibilityState === 'visible'
      ) {
        markRead(id, message.id);
      } else refreshUnread();
    }

    socket.on('workspace-chat.ready', () => {
      socketReady.current = true;
      socket.emit('workspace-chat.watch', workspaceId);
      refreshUnread();
      joinAndSync(socket);
    });

    function reconnecting() {
      socketReady.current = false;
      setConnection('reconnecting');
    }

    socket.on('disconnect', reconnecting);
    socket.on('connect_error', reconnecting);
    socket.on('workspace-message.created', (message: ServerMessage) => {
      if (message.workspaceId === workspaceId) incoming('team', message);
    });
    socket.on('direct-message.created', (message: ServerMessage) => {
      if (!message.conversationId) return;

      incoming(message.conversationId, message);
    });
    socket.on('workspace-chat.read', (updatedWorkspaceId: string) => {
      if (updatedWorkspaceId === workspaceId) refreshUnread();
    });
    socket.on('workspace-chat.unread-changed', (updatedWorkspaceId: string) => {
      if (updatedWorkspaceId === workspaceId) refreshUnread();
    });
    socket.on('direct-chat.read', refreshUnread);

    function refreshOnReturn() {
      if (document.visibilityState !== 'visible') return;

      refreshUnread();
      setAttempt((value) => value + 1);
    }

    document.addEventListener('visibilitychange', refreshOnReturn);

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshUnread();

      poll();
    }, 30_000);

    return () => {
      document.removeEventListener('visibilitychange', refreshOnReturn);
      window.clearInterval(timer);
      socketRef.current = null;
      socketReady.current = false;
      window.clearTimeout(connectTimer);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [workspaceId, token, profileId]);

  function joinAndSync(socket: ReturnType<typeof io>) {
    socket
      .timeout(5_000)
      .emit('workspace-chat.join', workspaceId, (error: Error | null, joined: boolean) => {
        if (socketRef.current !== socket || !socket.connected) return;

        setConnection(!error && joined ? 'connected' : 'reconnecting');

        if (activeThread.current) setAttempt((value) => value + 1);
      });
  }

  const chatOpen = selected !== null;

  useEffect(() => {
    const socket = socketRef.current;

    if (!socket || !socketReady.current) return;

    if (chatOpen) joinAndSync(socket);
    // Keep the authorized workspace subscription for message toasts outside Chat.
  }, [chatOpen, workspaceId]);

  useEffect(() => {
    if (selected) setNotices((current) => current.filter((item) => item.threadId !== selected));
  }, [selected]);

  async function openConversation(userId: string, username?: string) {
    const result: Conversation = await (
      await workspaceRequest('direct-conversations/' + userId, token, { method: 'POST' })
    ).json();

    if (!isCurrentScope()) throw new DOMException('Chat scope changed', 'AbortError');
    setConversations((current) => {
      const existing = current.find((item) => item.id === result.id);
      const enriched: Conversation = {
        ...existing,
        ...result,
        otherUsername: existing?.otherUsername ?? username ?? result.otherUsername,
      };

      return [enriched, ...current.filter((item) => item.id !== result.id)];
    });

    return result.id;
  }

  async function send(id: string, content: string, requestId?: string, replyToId?: string) {
    const payload: { content: string; requestId?: string; replyToId?: string } = {
      content: content.trim(),
    };

    if (requestId) payload.requestId = requestId;

    if (replyToId) payload.replyToId = replyToId;

    const options = jsonRequest('POST', payload);
    const message: ServerMessage = await (await workspaceRequest(path(id), token, options)).json();

    if (!isCurrentScope()) throw new DOMException('Chat scope changed', 'AbortError');
    merge(id, [message]);

    if (id !== 'team') {
      setConversations((current) => {
        const target = current.find((item) => item.id === id);

        if (!target) return current;

        const updated = { ...target, lastMessageAt: message.createdAt };

        return [updated, ...current.filter((item) => item.id !== id)];
      });
    }
  }

  useEffect(() => {
    setLoadingOlder(false);

    return () => {
      olderRequest.current?.abort();
      olderRequest.current = null;
    };
  }, [selected, token, workspaceId]);

  async function loadOlder() {
    if (!selected || !hasOlder[selected] || loading || olderRequest.current) return;

    const nextPage = (pages[selected] ?? 1) + 1;
    const controller = new AbortController();

    olderRequest.current = controller;
    setLoadingOlder(true);
    setThreadErrors((current) => (selected ? { ...current, [selected]: '' } : current));

    try {
      const items: ServerMessage[] = await (
        await workspaceRequest(path(selected) + '?page=' + nextPage + '&limit=' + pageSize, token, {
          signal: controller.signal,
        })
      ).json();

      if (controller.signal.aborted || !isCurrentScope()) return;

      merge(selected, items);
      setPages((current) => ({ ...current, [selected]: nextPage }));
      setHasOlder((current) => ({ ...current, [selected]: items.length === pageSize }));
    } catch {
      if (!controller.signal.aborted && isCurrentScope())
        setThreadErrors((current) => ({
          ...current,
          [selected]: 'Could not load older messages.',
        }));
    } finally {
      if (olderRequest.current === controller) {
        olderRequest.current = null;
        setLoadingOlder(false);
      }
    }
  }

  return {
    notices: currentCache ? notices.filter((item) => item.workspaceId === workspaceId) : [],
    dismissNotice: (messageId: string) =>
      setNotices((current) => current.filter((item) => item.message.id !== messageId)),
    conversations: currentCache ? conversations : [],
    messages: currentCache ? messages : {},
    search: async (
      id: string,
      query: string,
      page: number,
      _signal: AbortSignal,
    ): Promise<ServerMessage[]> => {
      const lower = query.trim().toLowerCase();
      const threadMessages = messages[id] ?? [];
      const filtered = threadMessages.filter(
        (m) => m.content && m.content.toLowerCase().includes(lower),
      );
      const limit = 25;
      const start = (page - 1) * limit;

      return filtered.slice(start, start + limit);
    },
    downloadAttachment: async () => {
      throw new Error('Attachments are not supported in conversations.');
    },
    workspaceUnread: currentCache ? workspaceUnread : 0,
    unreadTotal: currentCache ? workspaceUnread + directUnread : 0,
    loading,
    loadingOlder,
    error,
    backgroundError: currentCache ? (loaded ? threadError : '') || conversationError : '',
    loaded,
    connection,
    hasOlder: !!(currentCache && selected && hasOlder[selected]),
    openConversation,
    send,
    loadOlder,
    retry: () => {
      setThreadErrors((current) => (selected ? { ...current, [selected]: '' } : current));
      setAttempt((value) => value + 1);
    },
    reconnect: () => {
      const socket = socketRef.current;

      if (socket && socketReady.current) joinAndSync(socket);
      else socket?.connect();
    },
  };
}
