import { useEffect, useRef } from 'react';
import { useToasts } from '../../shared/notifications/ToastProvider';
import { performFriendshipAction, type Friendship } from './useFriendships';
import { workspaceRequest, WorkspaceRequestError } from './workspace-api';

/** Until friendship delivery events exist, poll only in visible, online sessions. */
export function useFriendRequestNotices(
  token: string | null,
  profileId: string,
  onOpen: () => void,
) {
  const { notify, dismiss } = useToasts();
  const open = useRef(onOpen);

  open.current = onOpen;

  useEffect(() => {
    if (!token || !profileId) return;

    let alive = true,
      inFlight = false,
      initial = true,
      blockedUntil = 0,
      lastStarted = 0,
      failures = 0;
    const read = new AbortController(),
      write = new AbortController();
    const pending = new Set<string>();
    const owned = new Map<string, string>();
    const storageKey = 'devup.friend-request-notices:' + profileId;
    let seen = new Set<string>();

    try {
      const stored = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');

      if (stored?.initialized && Array.isArray(stored.seen)) {
        seen = new Set(stored.seen.filter((value: unknown) => typeof value === 'string'));
        initial = false;
      }
    } catch {
      /* Storage is an optional deduplication hint. */
    }

    const remember = () => {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify({ initialized: true, seen: [...seen] }));
      } catch {}
    };

    async function respond(request: Friendship, action: 'accept' | 'reject') {
      if (pending.has(request.id)) return false;

      pending.add(request.id);

      try {
        await performFriendshipAction(token!, action, request.id, write.signal);

        if (!alive) return false;

        dismiss('friend-request-' + request.id, false);
        dismiss('friend-response-' + request.id, false);
        notify({
          kind: 'success',
          message: action === 'accept' ? 'Friend request accepted.' : 'Friend request declined.',
        });

        return true;
      } catch (error) {
        if (alive && !write.signal.aborted) {
          const changed =
            error instanceof WorkspaceRequestError && [403, 404, 409].includes(error.status);

          notify({
            id: 'friend-response-' + request.id,
            kind: changed ? 'warning' : 'error',
            message: changed
              ? 'Friend request is no longer pending.'
              : 'Could not respond to the friend request. Please try again.',
            version: String(Date.now()),
            actions: changed ? [{ label: 'Received', run: () => open.current() }] : undefined,
          });

          if (changed) dismiss('friend-request-' + request.id, false);
        }

        return false;
      } finally {
        pending.delete(request.id);
      }
    }

    async function poll() {
      if (
        !alive ||
        inFlight ||
        document.visibilityState !== 'visible' ||
        navigator.onLine === false ||
        Date.now() < blockedUntil ||
        Date.now() - lastStarted < 1000
      )
        return;

      inFlight = true;
      lastStarted = Date.now();

      try {
        const response = await workspaceRequest('friendships/requests', token, {
          signal: read.signal,
        });
        const result: unknown = await response.json();

        if (!Array.isArray(result)) throw new Error('Invalid friendship response');

        if (!alive) return;

        const requests = (result as Friendship[]).filter(
          (item) =>
            item.status === 'PENDING' &&
            item.requestedById !== profileId &&
            typeof item.id === 'string' &&
            typeof item.otherUser?.username === 'string',
        );
        const current = new Set(requests.map((item) => item.id + ':' + item.requestedAt));

        for (const [identity, id] of owned)
          if (!current.has(identity)) {
            dismiss(id, false);
            owned.delete(identity);
          }

        for (const request of requests) {
          const identity = request.id + ':' + request.requestedAt;

          if (!initial && !seen.has(identity)) {
            const id = 'friend-request-' + request.id;

            owned.set(identity, id);
            notify({
              id,
              kind: 'friend-request',
              title: request.otherUser.username,
              context: 'Friend request',
              message: 'Sent you a friend request.',
              avatar: { name: request.otherUser.username, url: request.otherUser.avatarUrl },
              version: request.requestedAt,
              onOpen: () => open.current(),
              actions: [
                { label: 'Accept', primary: true, run: () => respond(request, 'accept') },
                { label: 'Decline', run: () => respond(request, 'reject') },
              ],
            });
          }

          seen.add(identity);
        }

        // Keep active identities plus a bounded recent history, so renewed requests can notify again.
        seen = new Set([...current, ...[...seen].slice(-300)]);
        initial = false;
        remember();
        failures = 0;
        blockedUntil = 0;
      } catch (error) {
        if (alive && !read.signal.aborted) {
          failures++;
          blockedUntil =
            Date.now() +
            (error instanceof WorkspaceRequestError && error.status === 429
              ? Math.max(error.retryAfterMs ?? 60000, 30000)
              : Math.min(30000 * 2 ** Math.min(failures - 1, 4), 300000));
        }
      } finally {
        inFlight = false;
      }
    }

    const changed = (event: Event) => {
      if ((event as CustomEvent<string>).detail?.startsWith('friendships')) void poll();
    };

    const catchUp = () => void poll();

    void poll();

    const timer = setInterval(catchUp, 30000);

    window.addEventListener('focus', catchUp);
    window.addEventListener('online', catchUp);
    document.addEventListener('visibilitychange', catchUp);
    window.addEventListener('devup:data-changed', changed);

    return () => {
      alive = false;
      read.abort();
      write.abort();
      clearInterval(timer);
      window.removeEventListener('focus', catchUp);
      window.removeEventListener('online', catchUp);
      document.removeEventListener('visibilitychange', catchUp);
      window.removeEventListener('devup:data-changed', changed);

      for (const id of owned.values()) dismiss(id, false);
    };
  }, [token, profileId, notify, dismiss]);
}
