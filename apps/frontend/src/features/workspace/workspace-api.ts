import { getLocale } from '../../shared/i18n/locale';
import { useEffect, useState } from 'react';
import { assertCurrentSession, signOut } from '../auth/session';
import { notifyWorkspaceChange, useWorkspaceSync } from './workspace-sync';

export class WorkspaceRequestError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryAfterMs?: number,
  ) {
    super(message);
  }
}

function retryAfterDelay(value: string | null) {
  if (!value) return undefined;

  // Retry-After accepts either a delay in seconds or an absolute HTTP date.
  const seconds = Number(value);
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();

  return Number.isFinite(delay) ? Math.max(0, delay) : undefined;
}

export async function workspaceRequest(
  path: string,
  token: string | null,
  options: RequestInit = {},
) {
  const headers = new Headers(options.headers);

  headers.set('Authorization', 'Bearer ' + token);

  const response = await fetch('/api/' + path, { ...options, headers });

  assertCurrentSession(token);

  if (response.status === 401) signOut(true);

  if (!response.ok) {
    const details = await response.json().catch(() => null);

    assertCurrentSession(token);

    const message = details?.message;

    if (
      response.status === 409 &&
      typeof message === 'string' &&
      message.startsWith('This workspace is archived.')
    ) {
      window.dispatchEvent(new Event('devup:workspace-archived'));
    }

    throw new WorkspaceRequestError(
      response.status,
      Array.isArray(message)
        ? message.join(' ')
        : typeof message === 'string'
          ? message
          : 'Workspace request failed.',
      retryAfterDelay(response.headers.get('Retry-After')),
    );
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes((options.method ?? 'GET').toUpperCase()))
    notifyWorkspaceChange(path);

  return response;
}

export function jsonRequest(method: string, body: object): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

export function useWorkspaceData<T>(path: string, token: string | null) {
  const [data, setData] = useState<T>();
  const [loadedPath, setLoadedPath] = useState<string>();
  const [failedPath, setFailedPath] = useState<string>();
  const [errorMessage, setErrorMessage] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  useWorkspaceSync(path, !!token, () => setAttempt((current) => current + 1));

  useEffect(() => {
    const controller = new AbortController();

    if (!token) return;

    void workspaceRequest(path, token, { signal: controller.signal })
      .then((response) => response.json() as Promise<T>)
      .then((results) => {
        if (controller.signal.aborted) return;

        assertCurrentSession(token);
        setData(results);
        setLoadedPath(path);
        setFailedPath(undefined);
        setErrorMessage(undefined);
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          if (loadedPath === path) return; // Keep usable data during a background outage.

          setFailedPath(path);
          setErrorMessage(error instanceof Error ? error.message : String(error));
        }
      });

    return () => controller.abort();
  }, [path, token, attempt]);

  function retry() {
    setFailedPath(undefined);
    setAttempt((current) => current + 1);
  }

  return {
    data: loadedPath === path ? data : undefined,
    setData,
    error: failedPath === path,
    errorMessage,
    retry,
  };
}

export function useWorkspaceCollection<T>(path: string, token: string | null) {
  const { data, setData, error, errorMessage, retry } = useWorkspaceData<T[]>(path, token);

  return { items: data, setItems: setData, error, errorMessage, retry };
}

export const documentPageSize = 20;

export function documentPagePath(path: string, page: number, search: string, sort: string) {
  const query = new URLSearchParams({
    page: String(page),
    limit: String(documentPageSize),
    sort,
    lookahead: '1',
  });

  if (search.trim()) query.set('search', search.trim());

  return path + '?' + query;
}

export type WorkspaceFile = {
  id: string;
  taskId?: string | null;
  uploaderId: string | null;
  displayName: string;
  mimeType: string | null;
  sizeBytes: string;
  createdAt: string;
};

export function fileSize(bytes: string) {
  const size = Number(bytes);

  return new Intl.NumberFormat(getLocale(), {
    style: 'unit',
    unit: size < 1024 ? 'byte' : 'kilobyte',
    unitDisplay: 'short',
    maximumFractionDigits: 0,
  }).format(size < 1024 ? size : size / 1024);
}
