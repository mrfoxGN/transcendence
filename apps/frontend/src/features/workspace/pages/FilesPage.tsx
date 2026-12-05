import { safeImageUrl } from '../../../shared/security/safe-url';
import Stack from '@mui/material/Stack';
import { assertCurrentSession } from '../../auth/session-identity';
import { useFeedbackToast } from '../../../shared/notifications/ToastProvider';
import { i18nError, i18nLabel, i18nText } from '../../../shared/i18n/ui';
import { Button, IconButton, Input } from '../../../shared/ui';
import { getLocale } from '../../../shared/i18n/locale';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { Download, LayoutGrid, Link2, List, Pencil, Search, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Select } from '../../../shared/controls/Select';
import { IllustratedEmptyState } from '../../../shared/illustrations/EmptyIllustration';
import { Panel } from '../components';
import { FilePreview, FileThumbnail, FileTypeIcon, fileTypeAppearance } from '../FilePreview';
import type { PageHeading } from '../types';
import { uploadLimit, uploadWorkspaceFile } from '../upload-workspace-file';
import {
  documentPageSize,
  fileSize,
  jsonRequest,
  workspaceRequest,
  WorkspaceRequestError,
  type WorkspaceFile,
} from '../workspace-api';
import { useWorkspaceFiles } from '../workspace-files';
import type { Member } from '../workspace-tasks';
import { ActionMenu, DocumentPagination, Drawer, LoadingPanel } from '../WorkspaceControls';
import './files.css';

type FilesPageProps = {
  pageHeading: PageHeading;
  path: string;
  token: string | null;
  files?: WorkspaceFile[];
  members: Member[];
  onUpload: (file: WorkspaceFile) => void;
  onDelete: (id: string) => void;
  onRename: (file: WorkspaceFile) => void;
  onOpenTask: (id: string) => void;
  owner: boolean;
  readOnly?: boolean;
  profileId: string;
  onBackToTask?: () => void;
};

export function FilesPage({
  pageHeading,
  path,
  token,
  files,
  members,
  onUpload,
  onDelete,
  onRename,
  onOpenTask,
  owner,
  profileId,
  onBackToTask,
  readOnly = false,
}: FilesPageProps) {
  useLanguage();

  const input = useRef<HTMLInputElement>(null);
  const [selectedId, setSelectedId] = useState(() =>
    window.location.hash.startsWith('#file-') ? window.location.hash.slice(6) : '',
  );
  const [drawerOpen, setDrawerOpen] = useState(() => !!selectedId);
  const [view, setView] = useState<'list' | 'grid'>(() => {
    try {
      return localStorage.getItem('devup:files:view') === 'grid' ? 'grid' : 'list';
    } catch {
      return 'list';
    }
  });

  function changeView(value: 'list' | 'grid') {
    setView(value);

    try {
      localStorage.setItem('devup:files:view', value);
    } catch {
      /* Browsing still works without storage. */
    }
  }

  const [sort, setSort] = useState('recent');
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('');
  const [uploader, setUploader] = useState('');
  const [page, setPage] = useState(1);
  const filtered = !!(kind || uploader || search.trim());
  const {
    items: allFiles,
    setItems: setAllFiles,
    error: loadError,
    errorMessage: loadErrorMessage,
    retry,
  } = useWorkspaceFiles(path, token);
  const matchingFiles = allFiles
    ?.filter((item) => {
      const type = fileTypeAppearance(item).kind;
      const text =
        (item.mimeType ?? '').startsWith('text/') || /\.(txt|md|rtf)$/i.test(item.displayName);
      const category =
        type === 'image'
          ? 'image'
          : text
            ? 'text'
            : ['pdf', 'document', 'spreadsheet', 'presentation'].includes(type)
              ? 'document'
              : 'other';

      return (
        (!kind || category === kind) &&
        (!uploader || item.uploaderId === uploader) &&
        item.displayName.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
      );
    })
    .sort((a, b) =>
      sort === 'name'
        ? a.displayName.localeCompare(b.displayName)
        : sort === 'size'
          ? Number(b.sizeBytes) - Number(a.sizeBytes)
          : Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
  const listedFiles = matchingFiles?.slice(
    (page - 1) * documentPageSize,
    page * documentPageSize + 1,
  );
  const [linkedFile, setLinkedFile] = useState<WorkspaceFile>();
  const [fileError, setFileError] = useState(false);
  const [fileAttempt, setFileAttempt] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadName, setUploadName] = useState('');
  const uploadRequest = useRef<AbortController | null>(null);
  const [error, setError] = useState('');

  useFeedbackToast(error, error === 'Choose a file no larger than 10 MiB.' ? 'warning' : 'error');

  const [removing, setRemoving] = useState<WorkspaceFile>();
  const [deleting, setDeleting] = useState(false);
  const [renaming, setRenaming] = useState<WorkspaceFile>();
  const [renameName, setRenameName] = useState('');
  const [renameError, setRenameError] = useState('');
  const [renamePending, setRenamePending] = useState(false);
  const renameRequest = useRef<AbortController | null>(null);

  useFeedbackToast(renameError);
  const file =
    allFiles?.find((item) => item.id === selectedId) ??
    files?.find((item) => item.id === selectedId) ??
    (linkedFile?.id === selectedId ? linkedFile : undefined);
  const recent = [...(files ?? [])]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 4);

  useEffect(
    () => () => {
      uploadRequest.current?.abort();
      renameRequest.current?.abort();
    },
    [],
  );

  useEffect(() => {
    if (!drawerOpen || !selectedId || !token) return;

    const controller = new AbortController();

    void workspaceRequest(path + '/' + encodeURIComponent(selectedId), token, {
      signal: controller.signal,
    })
      .then((response) => response.json() as Promise<WorkspaceFile>)
      .then((result) => {
        if (!controller.signal.aborted) setLinkedFile(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFileError(true);
      });

    return () => controller.abort();
  }, [drawerOpen, selectedId, token, path, fileAttempt]);

  function person(item: WorkspaceFile) {
    const member = members.find((member) => member.userId === item.uploaderId);
    const name =
      item.uploaderId === profileId
        ? i18nText('You')
        : (member?.username ?? i18nText('Unknown uploader'));
    const initials = (member?.username ?? name)
      .split(/\s+/)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();

    return (
      <span className="wu-file-person">
        <span className="wu-file-avatar" aria-hidden="true">
          {initials}
          {safeImageUrl(member?.avatarUrl) && (
            <img
              src={safeImageUrl(member?.avatarUrl)}
              alt=""
              onError={(event) => {
                event.currentTarget.style.display = 'none';
              }}
            />
          )}
        </span>
        <span>{name}</span>
      </span>
    );
  }

  function beginRename(item: WorkspaceFile) {
    if (readOnly || !(owner || item.uploaderId === profileId)) return;

    setRenameName(item.displayName);
    setRenameError('');
    setRenaming(item);
  }

  async function renameFile() {
    if (!renaming || !token || readOnly || renameRequest.current) return;
    if (!(owner || renaming.uploaderId === profileId)) return;

    const displayName = renameName.trim();

    if (!displayName) {
      setRenameError('Enter a filename.');
      return;
    }

    if (displayName.length > 255 || /[\x00-\x1f\x7f/\\]/.test(displayName)) {
      setRenameError('Use at most 255 characters, without slashes or control characters.');
      return;
    }

    if (displayName === renaming.displayName) return;

    const controller = new AbortController();
    renameRequest.current = controller;
    setRenamePending(true);
    setRenameError('');

    try {
      const response = await workspaceRequest(path + '/' + encodeURIComponent(renaming.id), token, {
        ...jsonRequest('PATCH', { displayName }),
        signal: controller.signal,
      });
      const updated = (await response.json()) as WorkspaceFile;
      assertCurrentSession(token);
      if (controller.signal.aborted) return;

      // Update each visible source so list, recent cards and the inspector agree immediately.
      setAllFiles((current) => current?.map((item) => (item.id === updated.id ? updated : item)));
      setLinkedFile((current) => (current?.id === updated.id ? updated : current));
      onRename(updated);
      setRenaming(undefined);
    } catch (error) {
      if (controller.signal.aborted) return;
      setRenameError(
        error instanceof WorkspaceRequestError && error.status === 403
          ? 'You no longer have permission to rename this file.'
          : error instanceof WorkspaceRequestError && error.status === 404
            ? 'This file is no longer available. Refresh the list and try again.'
            : 'Could not rename the file.',
      );
    } finally {
      renameRequest.current = null;
      setRenamePending(false);
    }
  }

  function actions(item: WorkspaceFile) {
    return (
      <div className="wu-file-actions">
        <IconButton
          type="button"
          aria-label={i18nText('Download {v0}', { v0: item.displayName })}
          title={i18nText('Download file')}
          onClick={() => void download(item)}
        >
          <Download size={16} aria-hidden="true" />
        </IconButton>
        {!readOnly && (owner || item.uploaderId === profileId) && (
          <ActionMenu
            label={i18nText('Actions for ') + item.displayName}
            actions={[
              {
                get label() {
                  return i18nText('Rename file');
                },
                run: () => beginRename(item),
              },
              {
                get label() {
                  return i18nText('Delete file');
                },
                run: () => {
                  setError('');
                  setRemoving(item);
                },
              },
            ]}
          />
        )}
      </div>
    );
  }

  async function upload(file: File) {
    if (readOnly || !token || uploadRequest.current) return;

    if (file.size > uploadLimit) {
      setError('Choose a file no larger than 10 MiB.');

      return;
    }

    setUploading(true);
    setUploadProgress(0);
    setUploadName(file.name);
    setError('');

    const controller = new AbortController();

    uploadRequest.current = controller;

    try {
      const created = await uploadWorkspaceFile(
        path,
        token,
        file,
        setUploadProgress,
        controller.signal,
      );

      onUpload(created);
      retry();
    } catch (error) {
      if (!controller.signal.aborted)
        setError(error instanceof Error ? error.message : 'Could not upload the file.');
    } finally {
      uploadRequest.current = null;
      setUploading(false);
    }
  }

  async function removeFile() {
    if (!removing || deleting) return;

    setDeleting(true);

    try {
      await workspaceRequest(path + '/' + encodeURIComponent(removing.id), token, {
        method: 'DELETE',
      });
      onDelete(removing.id);
      retry();

      if (selectedId === removing.id) setSelectedId('');

      setRemoving(undefined);
      setDrawerOpen(false);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not delete the file.');
    } finally {
      setDeleting(false);
    }
  }

  async function download(file: WorkspaceFile) {
    setError('');

    try {
      const response = await workspaceRequest(
        path + '/' + encodeURIComponent(file.id) + '/download',
        token,
      );
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');

      link.href = url;
      link.download = file.displayName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch {
      setError('Could not download the file. Try again.');
    }
  }

  function selectFile(id: string) {
    setSelectedId(id);
    setFileError(false);
    setError('');
    setDrawerOpen(true);
  }

  function details(item: WorkspaceFile) {
    return (
      <>
        <FilePreview key={item.id} file={item} path={path} token={token} />
        <div className="wu-file-detail-heading">
          <FileTypeIcon file={item} />
          <h3>{item.displayName}</h3>
        </div>
        <dl className="wu-file-metadata">
          <div>
            <dt>{i18nText('File type')}</dt>
            <dd>{i18nLabel(fileTypeAppearance(item).label)}</dd>
          </div>
          <div>
            <dt>{i18nText('Size')}</dt>
            <dd>{fileSize(item.sizeBytes)}</dd>
          </div>
          <div>
            <dt>{i18nText('Uploaded')}</dt>
            <dd>{new Date(item.createdAt).toLocaleDateString(getLocale())}</dd>
          </div>
          <div>
            <dt>{i18nText('Uploaded by')}</dt>
            <dd>{person(item)}</dd>
          </div>
        </dl>
        <div className="wu-file-detail-actions">
          <Button
            variant="secondary"
            className="wu-button--with-icon"
            type="button"
            onClick={() => void download(item)}
          >
            <Download size={15} aria-hidden="true" />
            {i18nText('Download')}{' '}
          </Button>
          {!readOnly && (owner || item.uploaderId === profileId) && (
            <Button
              variant="secondary"
              className="wu-button--with-icon"
              type="button"
              onClick={() => beginRename(item)}
            >
              <Pencil size={15} aria-hidden="true" />
              {i18nText('Rename file')}
            </Button>
          )}
          {item.taskId && (
            <Button
              variant="secondary"
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                onOpenTask(item.taskId!);
              }}
            >
              <Link2 size={16} />
              {i18nText('Open linked task')}{' '}
            </Button>
          )}
        </div>
      </>
    );
  }

  return (
    <div className="wu-files-workbench">
      {pageHeading(
        !readOnly && (
          <div className="wu-file-upload-control">
            <span className="wu-muted">{i18nText('Up to 10 MiB per file')}</span>
            <Button
              variant="primary"
              className="wu-button--with-icon"
              type="button"
              disabled={uploading || !token}
              onClick={() => input.current?.click()}
            >
              <Upload size={15} aria-hidden="true" />
              {uploading ? i18nText('Uploading…') : i18nText('Upload file')}
            </Button>
          </div>
        ),
      )}
      {onBackToTask && (
        <button className="wu-text-button" type="button" onClick={onBackToTask}>
          {i18nText('Back to task')}{' '}
        </button>
      )}
      <input
        ref={input}
        type="file"
        hidden
        onChange={(event) => {
          const chosen = event.currentTarget.files?.[0];

          event.currentTarget.value = '';

          if (chosen) void upload(chosen);
        }}
      />
      {!readOnly && uploading && (
        <div className="wu-file-upload-status">
          {
            <>
              <span role="status">
                {uploadProgress === 100
                  ? i18nText('Saving ') + uploadName + '…'
                  : i18nText('Uploading ') + uploadName + ' · ' + uploadProgress + '%'}
              </span>
              <progress aria-label={i18nText('Upload progress')} max={100} value={uploadProgress} />
              <button
                className="wu-text-button"
                type="button"
                disabled={uploadProgress === 100}
                onClick={() => uploadRequest.current?.abort()}
              >
                {i18nText('Cancel upload')}{' '}
              </button>
            </>
          }
        </div>
      )}
      {error && !(drawerOpen && file) && !removing && <p>{i18nError(error)}</p>}
      {recent.length > 0 && (
        <section className="wu-recent-files" aria-labelledby="wu-recent-files-heading">
          <h2 id="wu-recent-files-heading">{i18nText('Recent files')}</h2>
          <ul>
            {recent.map((item) => (
              <li key={item.id}>
                <button
                  className="wu-recent-file"
                  type="button"
                  onClick={() => selectFile(item.id)}
                >
                  <FileTypeIcon file={item} />
                  <span>
                    <strong title={item.displayName}>{item.displayName}</strong>
                    <small>
                      {fileSize(item.sizeBytes)} ·{' '}
                      {new Date(item.createdAt).toLocaleDateString(getLocale(), {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Panel className="wu-list-panel">
        <Stack
          className="wu-list-toolbar wu-files-toolbar"
          data-mui-layout="files"
          direction="row"
          spacing="12px"
          useFlexGap
          sx={{ flexWrap: 'wrap', alignItems: 'center' }}
        >
          <h2>{i18nText('All files')}</h2>
          <label className="wu-list-search">
            <Search size={16} aria-hidden="true" />
            <Input
              type="search"
              aria-label={i18nText('Search files')}
              placeholder={i18nText('Search filenames')}
              maxLength={200}
              value={search}
              onChange={(event) => {
                setSearch(event.currentTarget.value);
                setPage(1);
              }}
            />
          </label>
          <label className="wu-file-sort">
            {i18nText('Sort by')}{' '}
            <Select
              className="wu-select"
              value={sort}
              onChange={(event) => {
                setSort(event.currentTarget.value);
                setPage(1);
              }}
            >
              <option value="recent">{i18nText('Newest first')}</option>
              <option value="name">{i18nText('Name A–Z')}</option>
              <option value="size">{i18nText('Largest first')}</option>
            </Select>
          </label>
        </Stack>
        <div className="wu-file-filters" role="group" aria-label={i18nText('File filters')}>
          <div className="wu-file-type-tabs" role="group" aria-label={i18nText('File type')}>
            {[
              ['', 'All files'],
              ['image', 'Images'],
              ['document', 'Documents'],
              ['text', 'Text files'],
              ['other', 'Other'],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={kind === value}
                onClick={() => {
                  setKind(value);
                  setPage(1);
                }}
              >
                {i18nLabel(label)}
              </button>
            ))}
          </div>
          <label className="wu-field-label">
            {i18nText('Uploaded by')}{' '}
            <Select
              value={uploader}
              onChange={(event) => {
                setUploader(event.target.value);
                setPage(1);
              }}
            >
              <option value="">{i18nText('Anyone')}</option>
              {members.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.username}
                </option>
              ))}
            </Select>
          </label>
          {filtered && (
            <button
              className="wu-text-button"
              type="button"
              onClick={() => {
                setKind('');
                setUploader('');
                setSearch('');
                setPage(1);
              }}
            >
              {i18nText('Clear filters')}{' '}
            </button>
          )}
          <div className="wu-file-view-toggle" role="group" aria-label={i18nText('File view')}>
            <button
              type="button"
              aria-label={i18nText('List view')}
              aria-pressed={view === 'list'}
              onClick={() => changeView('list')}
            >
              <List size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={i18nText('Grid view')}
              aria-pressed={view === 'grid'}
              onClick={() => changeView('grid')}
            >
              <LayoutGrid size={17} aria-hidden="true" />
            </button>
          </div>
        </div>
        {loadError && (
          <p role="alert">
            {loadErrorMessage || i18nText('Could not load files.')}{' '}
            <button className="wu-text-button" onClick={retry}>
              {i18nText('Try again')}{' '}
            </button>
          </p>
        )}
        {!listedFiles && !loadError && <LoadingPanel label={i18nText('Loading workspace files')} />}
        {listedFiles?.length === 0 && (
          <div className="wu-object-empty">
            <IllustratedEmptyState
              kind={filtered ? 'search' : 'files'}
              title={filtered ? i18nText('No matching files') : i18nText('No files shared yet')}
              detail={
                filtered
                  ? i18nText('Try a different search or clear your filters.')
                  : i18nText('Upload the documents your team needs.')
              }
              action={
                filtered
                  ? i18nText('Clear filters')
                  : !readOnly
                    ? i18nText('Upload file')
                    : undefined
              }
              onAction={
                filtered
                  ? () => {
                      setSearch('');
                      setKind('');
                      setUploader('');
                      setPage(1);
                    }
                  : () => input.current?.click()
              }
            />
          </div>
        )}
        {!!listedFiles?.length && view === 'list' && (
          <table
            className="wu-table wu-list-table wu-files-table"
            role="table"
            aria-label={i18nText('Workspace files')}
          >
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col">{i18nText('Name')}</th>
                <th scope="col">{i18nText('Date added')}</th>
                <th scope="col">{i18nText('Size')}</th>
                <th scope="col">{i18nText('Uploaded by')}</th>
                <th scope="col">
                  <span className="wu-visually-hidden">{i18nText('Actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {listedFiles.slice(0, documentPageSize).map((item) => (
                <tr key={item.id} role="row">
                  <td role="cell">
                    <button
                      className="wu-list-item-name"
                      type="button"
                      onClick={() => selectFile(item.id)}
                    >
                      <FileTypeIcon file={item} />
                      <span>{item.displayName}</span>
                    </button>
                  </td>
                  <td
                    role="cell"
                    data-label="Date added"
                    data-label-text={i18nLabel('Date added')}
                    className="wu-muted"
                  >
                    {new Date(item.createdAt).toLocaleDateString(getLocale())}
                  </td>
                  <td
                    role="cell"
                    data-label="Size"
                    data-label-text={i18nLabel('Size')}
                    className="wu-muted"
                  >
                    {fileSize(item.sizeBytes)}
                  </td>
                  <td
                    role="cell"
                    data-label="Uploaded by"
                    data-label-text={i18nLabel('Uploaded by')}
                  >
                    {person(item)}
                  </td>
                  <td role="cell" className="wu-file-actions-cell">
                    {actions(item)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!!listedFiles?.length && view === 'grid' && (
          <ul className="wu-files-grid" aria-label={i18nText('Workspace files')}>
            {listedFiles.slice(0, documentPageSize).map((item) => (
              <li className="wu-file-card" key={item.id}>
                <button
                  className="wu-file-card-open"
                  type="button"
                  onClick={() => selectFile(item.id)}
                >
                  <div className="wu-file-card-visual">
                    <FileThumbnail file={item} />
                  </div>
                  <span className="wu-file-card-name" title={item.displayName}>
                    {item.displayName}
                  </span>
                  <span className="wu-file-card-caption">
                    {i18nLabel(fileTypeAppearance(item).label)} · {fileSize(item.sizeBytes)}
                  </span>
                </button>
                <div className="wu-file-card-footer">
                  {person(item)}
                  {actions(item)}
                </div>
              </li>
            ))}
          </ul>
        )}
        <DocumentPagination page={page} count={listedFiles?.length} onPage={setPage} />
      </Panel>
      {drawerOpen && !renaming && (
        <Drawer title={i18nText('File details')} onClose={() => setDrawerOpen(false)}>
          <div className="wu-file-inspector">
            {fileError ? (
              <p role="alert">
                {i18nText(
                  'This file could not be opened. It may have been removed or you may not have access.',
                )}{' '}
                <button
                  className="wu-text-button"
                  onClick={() => {
                    setFileError(false);
                    setFileAttempt((value) => value + 1);
                  }}
                >
                  {i18nText('Try again')}{' '}
                </button>
              </p>
            ) : file ? (
              details(file)
            ) : (
              <LoadingPanel label={i18nText('Loading file details')} />
            )}
            {error && <p>{i18nError(error)}</p>}
          </div>
        </Drawer>
      )}
      {renaming && (
        <Drawer
          title={i18nText('Rename file')}
          confirmation
          closeDisabled={renamePending}
          onClose={() => {
            setRenaming(undefined);
            setRenameError('');
          }}
        >
          <form
            className="wu-column-form"
            onSubmit={(event) => {
              event.preventDefault();
              void renameFile();
            }}
          >
            <label className="wu-field-label">
              {i18nText('Filename')}
              <Input
                autoFocus
                required
                maxLength={255}
                value={renameName}
                disabled={renamePending}
                aria-describedby={renameError ? 'file-rename-error' : undefined}
                onChange={(event) => {
                  setRenameName(event.currentTarget.value);
                  setRenameError('');
                }}
              />
            </label>
            {renameError && (
              <p id="file-rename-error" role="alert">
                {i18nError(renameError)}
              </p>
            )}
            <div className="wu-modal-actions">
              <Button
                variant="secondary"
                type="button"
                disabled={renamePending}
                onClick={() => {
                  setRenaming(undefined);
                  setRenameError('');
                }}
              >
                {i18nText('Cancel')}
              </Button>
              <Button
                variant="primary"
                type="submit"
                disabled={renamePending || renameName.trim() === renaming.displayName}
              >
                {renamePending ? i18nText('Renaming…') : i18nText('Rename')}
              </Button>
            </div>
          </form>
        </Drawer>
      )}
      {removing && (
        <Drawer
          title={i18nText('Delete {v0}?', { v0: removing.displayName })}
          confirmation
          onClose={() => {
            setRemoving(undefined);
            setError('');
          }}
        >
          <p>{i18nText('This removes the file from the workspace.')}</p>
          {error && <p>{i18nError(error)}</p>}
          <div className="wu-modal-actions">
            <button
              className="wu-button wu-button--secondary"
              autoFocus
              disabled={deleting}
              onClick={() => {
                setRemoving(undefined);
                setError('');
              }}
            >
              {i18nText('Cancel')}{' '}
            </button>
            <button
              className="wu-button wu-button--primary"
              disabled={deleting}
              onClick={() => void removeFile()}
            >
              {i18nText('Delete file')}{' '}
            </button>
          </div>
        </Drawer>
      )}
    </div>
  );
}
