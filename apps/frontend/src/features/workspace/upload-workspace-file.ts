import { isCurrentSession, signOut } from '../auth/session';
import { notifyWorkspaceChange } from './workspace-sync';
import { WorkspaceRequestError, type WorkspaceFile } from './workspace-api';

export const uploadLimit = 10 * 1024 * 1024;

/** Client feedback only: the server must independently validate uploaded content.
 * Other formats remain downloadable because the API has no file-type allowlist.
 */
export async function validateWorkspaceUpload(file: File) {
  if (file.size > uploadLimit) throw new Error('Choose a file no larger than 10 MiB.');

  const extension = file.name.toLowerCase().split('.').pop();
  const mime = file.type.toLowerCase().split(';')[0];
  const formats = [
    {
      extensions: ['png'],
      mime: 'image/png',
      matches: (b: Uint8Array) => [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => b[i] === v),
    },
    {
      extensions: ['jpg', 'jpeg', 'jfif'],
      mime: 'image/jpeg',
      matches: (b: Uint8Array) => b[0] === 255 && b[1] === 216 && b[2] === 255,
    },
    {
      extensions: ['gif'],
      mime: 'image/gif',
      matches: (b: Uint8Array) =>
        ['GIF87a', 'GIF89a'].includes(new TextDecoder().decode(b.slice(0, 6))),
    },
    {
      extensions: ['webp'],
      mime: 'image/webp',
      matches: (b: Uint8Array) =>
        new TextDecoder().decode(b.slice(0, 4)) === 'RIFF' &&
        new TextDecoder().decode(b.slice(8, 12)) === 'WEBP',
    },
    {
      extensions: ['pdf'],
      mime: 'application/pdf',
      matches: (b: Uint8Array) => new TextDecoder().decode(b.slice(0, 5)) === '%PDF-',
    },
  ];
  const byExtension = formats.find((format) => format.extensions.includes(extension ?? ''));
  const byMime = formats.find((format) => format.mime === mime);

  if (byExtension && byMime && byExtension !== byMime) {
    throw new Error('The file contents do not match its type. Choose the original file.');
  }

  const format = byExtension ?? byMime;

  if (format && !format.matches(new Uint8Array(await file.slice(0, 16).arrayBuffer()))) {
    throw new Error('The file contents do not match its type. Choose the original file.');
  }
}

export async function uploadWorkspaceFile(
  path: string,
  token: string,
  file: File,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
) {
  await validateWorkspaceUpload(file);

  if (signal.aborted) throw new DOMException('Upload cancelled.', 'AbortError');

  return new Promise<WorkspaceFile>((resolve, reject) => {
    const request = new XMLHttpRequest();

    const abort = () => request.abort();

    request.open('POST', '/api/' + path);
    request.setRequestHeader('Authorization', 'Bearer ' + token);
    request.responseType = 'json';
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onload = () => {
      if (!isCurrentSession(token)) {
        reject(new DOMException('Session changed.', 'AbortError'));

        return;
      }

      if (request.status === 401) signOut(true);

      if (request.status >= 200 && request.status < 300 && request.response?.id) {
        notifyWorkspaceChange(path);
        resolve(request.response);

        return;
      }

      const message = request.response?.message;

      if (
        request.status === 409 &&
        typeof message === 'string' &&
        message.startsWith('This workspace is archived.')
      ) {
        window.dispatchEvent(new Event('devup:workspace-archived'));
      }

      reject(
        new WorkspaceRequestError(
          request.status,
          request.status === 413
            ? 'Choose a file no larger than 10 MiB.'
            : typeof message === 'string'
              ? message
              : 'Could not upload the file.',
        ),
      );
    };
    request.onerror = () =>
      reject(new Error('Could not upload the file. Check your connection and try again.'));
    request.onabort = () => reject(new DOMException('Upload cancelled.', 'AbortError'));
    request.onloadend = () => signal.removeEventListener('abort', abort);
    signal.addEventListener('abort', abort, { once: true });

    const body = new FormData();

    body.set('file', file);
    request.send(body);
  });
}
