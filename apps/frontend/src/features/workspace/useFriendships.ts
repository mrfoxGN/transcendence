import { useFeedbackToast } from '../../shared/notifications/ToastProvider';
import { useCallback, useEffect, useRef, useState } from 'react';
import { workspaceRequest, WorkspaceRequestError } from './workspace-api';

export type FriendUser = { id: string; username: string; avatarUrl: string | null };

export type Friendship = {
  id: string;
  otherUser: FriendUser;
  requestedById: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED';
  requestedAt: string;
  respondedAt: string | null;
};

export type FriendshipAction = 'request' | 'accept' | 'reject' | 'cancel' | 'remove';

type Snapshot = { friends: Friendship[]; requests: Friendship[] };

/** The same supported mutation contract is used by People and request notifications. */
export function performFriendshipAction(
  token: string,
  action: FriendshipAction,
  id: string,
  signal?: AbortSignal,
) {
  const path =
    action === 'request'
      ? 'friendships/requests/' + encodeURIComponent(id)
      : action === 'remove'
        ? 'friendships/' + encodeURIComponent(id)
        : 'friendships/requests/' +
          encodeURIComponent(id) +
          (action === 'cancel' ? '' : '/' + action);

  return workspaceRequest(path, token, {
    method: action === 'cancel' || action === 'remove' ? 'DELETE' : 'POST',
    signal,
  });
}

/** Account-wide relationships, fetched while a people or member profile view is mounted. */
export function useFriendships(token: string) {
  const [data, setData] = useState<Snapshot>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useFeedbackToast(error, error.startsWith('This relationship changed.') ? 'warning' : 'error');

  const [notice, setNotice] = useState('');

  useFeedbackToast(notice, 'success');

  const [pendingId, setPendingId] = useState('');
  const pending = useRef(false);
  const alive = useRef(false);
  const read = useRef<AbortController | undefined>(undefined);
  const write = useRef<AbortController | undefined>(undefined);

  const refresh = useCallback(async () => {
    read.current?.abort();

    const controller = new AbortController();

    read.current = controller;
    setLoading(true);

    try {
      const [friends, requests] = await Promise.all(
        ['friendships', 'friendships/requests'].map(async (path) => {
          const response = await workspaceRequest(path, token, { signal: controller.signal });
          const result: unknown = await response.json();

          if (!Array.isArray(result)) throw new Error('Could not load friendships.');

          return result as Friendship[];
        }),
      );

      if (!controller.signal.aborted && alive.current) {
        setData({ friends, requests });
        setError('');

        return true;
      }

      return false;
    } catch {
      if (!controller.signal.aborted && alive.current) setError('Could not load friendships.');

      return false;
    } finally {
      if (!controller.signal.aborted && alive.current) setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    alive.current = true;
    void refresh();

    const catchUp = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false && !pending.current)
        void refresh();
    };

    const interval = window.setInterval(catchUp, 30_000);

    const changed = (event: Event) => {
      if ((event as CustomEvent<string>).detail?.startsWith('friendships')) catchUp();
    };

    window.addEventListener('devup:data-changed', changed);
    window.addEventListener('focus', catchUp);
    window.addEventListener('online', catchUp);
    document.addEventListener('visibilitychange', catchUp);

    return () => {
      alive.current = false;
      read.current?.abort();
      write.current?.abort();
      clearInterval(interval);
      window.removeEventListener('devup:data-changed', changed);
      window.removeEventListener('focus', catchUp);
      window.removeEventListener('online', catchUp);
      document.removeEventListener('visibilitychange', catchUp);
    };
  }, [refresh]);

  async function act(action: FriendshipAction, id: string) {
    if (pending.current) return false;

    pending.current = true;
    read.current?.abort();

    const controller = new AbortController();

    write.current = controller;
    setPendingId(id);
    setError('');
    setNotice('');

    try {
      await performFriendshipAction(token, action, id, controller.signal);

      if (!alive.current) return false;

      setNotice(
        {
          request: 'Friend request sent.',
          accept: 'Friend request accepted.',
          reject: 'Friend request declined.',
          cancel: 'Friend request cancelled.',
          remove: 'Friend removed.',
        }[action],
      );
      await refresh();

      return true;
    } catch (error) {
      if (!controller.signal.aborted && alive.current) {
        if (error instanceof WorkspaceRequestError && [403, 404, 409].includes(error.status)) {
          const refreshed = await refresh();

          if (alive.current && refreshed)
            setError('This relationship changed. Review the refreshed list and try again.');
        } else setError('Could not update the friendship. Please try again.');
      }

      return false;
    } finally {
      pending.current = false;

      if (alive.current) {
        setPendingId('');
        setLoading(false);
      }
    }
  }

  return { data, loading, error, notice, pendingId, refresh, act };
}
