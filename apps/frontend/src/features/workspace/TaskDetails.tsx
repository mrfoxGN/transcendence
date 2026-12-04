import { Check, Eye, Link2, MessageSquare, Pencil, RefreshCw, Send, Trash2 } from 'lucide-react';
import './task-details.css';
import { useFeedbackToast } from '../../shared/notifications/ToastProvider';
import { calendarDate, formatTaskDue } from './workspace-calendar';
import { i18nError, i18nLabel, i18nText } from '../../shared/i18n/ui';
import { Avatar, Button, Input, Textarea } from '../../shared/ui';
import { getLocale } from '../../shared/i18n/locale';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { useEffect, useRef, useState, type FocusEvent, type ReactNode } from 'react';
import { Select } from '../../shared/controls/Select';
import { Drawer } from './WorkspaceControls';
import { finishInputEdit, saveTextOnBlur } from './autosave';
import { Pill, TaskPriority } from './components';
import type { Task } from './types';
import {
  jsonRequest,
  useWorkspaceCollection,
  workspaceRequest,
  WorkspaceRequestError,
  type WorkspaceFile,
} from './workspace-api';
import {
  allTaskColumns,
  canTransition,
  statusCodes,
  taskPriorities,
  type Member,
} from './workspace-tasks';

type Comment = { id: string; authorId: string | null; content: string; createdAt: string };

type Dependency = { id: string; dependsOnTaskId: string };

type TaskEdit = { suffix: string; method: string; body?: Record<string, unknown> };

export function TaskDetails({
  task,
  tasks,
  members,
  token,
  profileId,
  onClose,
  onChange,
  files,
  openTask,
  openFile,
  onBack,
  projectSection,
  today = calendarDate(new Date(), 'Africa/Casablanca'),
  readOnly = false,
  canDelete,
}: {
  task: Task;
  tasks: Task[];
  members: Member[];
  token: string | null;
  profileId: string;
  onClose: () => void;
  onChange: () => void;
  files: WorkspaceFile[];
  openTask: (task: Task) => void;
  openFile: (file: WorkspaceFile) => void;
  onBack?: () => void;
  projectSection?: ReactNode;
  today?: string;
  readOnly?: boolean;
  canDelete: boolean;
}) {
  useLanguage();

  const path = 'tasks/' + task.id;
  const [watching, setWatching] = useState<boolean>();
  const [watchBusy, setWatchBusy] = useState(false);
  const [watchError, setWatchError] = useState('');
  const [watchRetry, setWatchRetry] = useState(0);

  useEffect(() => {
    if (!token) return;

    const controller = new AbortController();

    setWatchError('');
    void workspaceRequest(path + '/watch', token, { signal: controller.signal })
      .then((response) => response.json())
      .then((result: { watching: boolean }) => {
        if (!controller.signal.aborted) setWatching(result.watching);
      })
      .catch(() => {
        if (!controller.signal.aborted) setWatchError('Could not load watch status.');
      });

    return () => controller.abort();
  }, [path, token, watchRetry]);

  async function toggleWatch() {
    if (watching === undefined || watchBusy) return;

    setWatchBusy(true);
    setWatchError('');

    try {
      const response = await workspaceRequest(path + '/watch', token, {
        method: watching ? 'DELETE' : 'PUT',
      });
      const result: { watching: boolean } = await response.json();

      setWatching(result.watching);
    } catch {
      setWatchError('Could not update watch status. Try again.');
    } finally {
      setWatchBusy(false);
    }
  }

  const comments = useWorkspaceCollection<Comment>(path + '/comments', token);
  const dependencies = useWorkspaceCollection<Dependency>(path + '/dependencies', token);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useFeedbackToast(error);

  const [notice, setNotice] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editingComment, setEditingComment] = useState<string>();
  const [commentDraft, setCommentDraft] = useState('');
  const [newComment, setNewComment] = useState('');
  const [columnDraft, setColumnDraft] = useState<string>();

  useEffect(() => setColumnDraft(undefined), [task.id, task.status]);

  const [editingTask, setEditingTask] = useState(false);
  const [assigneeDraft, setAssigneeDraft] = useState<string>();
  const [failedEdits, setFailedEdits] = useState<Record<string, TaskEdit>>({});

  useEffect(() => setAssigneeDraft(undefined), [task.id, task.assigneeId]);

  const [linkToCopy, setLinkToCopy] = useState('');
  const [linkCopied, setLinkCopied] = useState(false);
  const latestEdits = useRef<Record<string, TaskEdit>>({});
  const queue = useRef(Promise.resolve());
  const pending = useRef(0);
  const isCancelled = statusCodes[task.status] === 'CANCELLED';
  const locked = readOnly || isCancelled;
  const canControlTask =
    !locked && (canDelete || !task.assigneeId || task.assigneeId === profileId);

  function clearFailedEdit(key: string) {
    setFailedEdits((current) => {
      if (!current[key]) return current;

      const next = { ...current };

      delete next[key];

      return next;
    });
  }

  function mutate(
    suffix: string,
    method: string,
    body?: Record<string, unknown>,
    editKey?: string,
  ) {
    if (!token || readOnly || (isCancelled && !(method === 'DELETE' && suffix === ''))) {
      return Promise.resolve(false);
    }

    const edit = { suffix, method, body };

    if (editKey) latestEdits.current[editKey] = edit;

    pending.current += 1;
    setBusy(true);

    const request = queue.current.then(async () => {
      setError('');
      setNotice('');

      try {
        await workspaceRequest(path + suffix, token, body ? jsonRequest(method, body) : { method });

        if (suffix.startsWith('/comments')) comments.retry();
        else if (suffix.startsWith('/dependencies')) dependencies.retry();
        else onChange();

        if (editKey && latestEdits.current[editKey] === edit) {
          clearFailedEdit(editKey);
        }

        setNotice('Saved.');

        return true;
      } catch (error) {
        setError(error instanceof Error ? error.message : 'Try again.');

        if (editKey && latestEdits.current[editKey] === edit) {
          if (error instanceof WorkspaceRequestError && error.status === 403) {
            delete latestEdits.current[editKey];
            clearFailedEdit(editKey);
            setEditingTask(false);
          } else {
            setFailedEdits((current) => ({ ...current, [editKey]: edit }));
          }
        }

        return false;
      } finally {
        pending.current -= 1;

        if (!pending.current) setBusy(false);
      }
    });

    queue.current = request.then(() => undefined);

    return request;
  }

  function updateAssignee(userId: string) {
    if (!token || locked) return Promise.resolve(false);

    setAssigneeDraft(userId);

    const targetUserId = userId || null;
    const currentAssigneeId = task.assigneeId ?? null;

    if (targetUserId === currentAssigneeId) return Promise.resolve(true);

    const editKey = 'assignee';
    const edit = { suffix: '/assignment', method: 'ASSIGN', body: { userId: targetUserId } };

    latestEdits.current[editKey] = edit;
    pending.current += 1;
    setBusy(true);

    const request = queue.current.then(async () => {
      setError('');
      setNotice('');

      try {
        if (!targetUserId) {
          try {
            await workspaceRequest(path + '/assignment', token, { method: 'DELETE' });
          } catch (delError) {
            if (!(delError instanceof WorkspaceRequestError && delError.status === 404)) {
              throw delError;
            }
          }
        }

        if (targetUserId) {
          await workspaceRequest(
            path + '/assignment',
            token,
            jsonRequest('POST', { userId: targetUserId }),
          );
        }

        onChange();

        if (latestEdits.current[editKey] === edit) {
          clearFailedEdit(editKey);
        }

        setNotice('Saved.');

        return true;
      } catch (error) {
        setError(error instanceof Error ? error.message : 'Try again.');

        if (latestEdits.current[editKey] === edit) {
          setAssigneeDraft(undefined);

          if (error instanceof WorkspaceRequestError && error.status === 403) {
            delete latestEdits.current[editKey];
            clearFailedEdit(editKey);
          } else {
            setFailedEdits((current) => ({ ...current, [editKey]: edit }));
          }
        }

        return false;
      } finally {
        pending.current -= 1;

        if (!pending.current) setBusy(false);
      }
    });

    queue.current = request.then(() => undefined);

    return request;
  }

  const save = (key: string, value: string | null) =>
    void mutate('', 'PATCH', { [key]: value }, key);

  function saveFieldOnBlur(
    event: FocusEvent<HTMLInputElement | HTMLTextAreaElement>,
    key: string,
    saved: string,
    nullable = false,
  ) {
    const lastValue = latestEdits.current[key]?.body?.[key];
    const previous = lastValue === null ? '' : typeof lastValue === 'string' ? lastValue : saved;

    saveTextOnBlur(event, previous, (value) => save(key, nullable && !value ? null : value));
  }

  function retryEdits() {
    for (const [key, edit] of Object.entries(failedEdits)) {
      if (latestEdits.current[key] === edit) {
        if (key === 'assignee') {
          void updateAssignee(String(edit.body?.userId ?? ''));
        } else {
          void mutate(edit.suffix, edit.method, edit.body, key);
        }
      }
    }
  }

  async function copyTaskLink() {
    const url = new URL(location.href);

    url.searchParams.set('page', statusCodes[task.status] === 'BACKLOG' ? 'backlog' : 'board');
    url.searchParams.set('task', task.taskKey ?? task.id);
    url.hash = '';

    try {
      await navigator.clipboard.writeText(url.href);
      setLinkCopied(true);
      setLinkToCopy('');
    } catch {
      setLinkToCopy(url.href);
    }
  }

  const currentStatusCode = statusCodes[task.status];
  const currentColumn = allTaskColumns.find((column) => column.status === currentStatusCode);
  const destinations = allTaskColumns.filter(
    (column) => column.status !== currentStatusCode && canTransition(task.status, column.label),
  );
  const hasFailedEdits = Object.keys(failedEdits).length > 0;

  return (
    <Drawer
      title={task.title}
      onClose={onClose}
      className="wu-task-drawer"
      headerActions={
        canControlTask && !editingTask ? (
          <Button
            className="wu-task-action wu-button--with-icon"
            onClick={() => setEditingTask(true)}
          >
            <Pencil size={16} aria-hidden="true" />
            {i18nText('Edit task')}
          </Button>
        ) : undefined
      }
    >
      <div className="wu-task-inspector">
        <div className="wu-task-toolbar">
          {task.taskKey && <Pill>{task.taskKey}</Pill>}
          <div className="wu-task-toolbar-actions">
            <Button
              className="wu-task-action wu-button--with-icon"
              onClick={() => void copyTaskLink()}
            >
              {linkCopied ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <Link2 size={16} aria-hidden="true" />
              )}
              {i18nText('Copy link')}
            </Button>
            {watching !== undefined && (
              <Button
                className="wu-task-action wu-button--with-icon"
                aria-pressed={watching}
                title={watching ? i18nText('Unwatch task') : undefined}
                disabled={watchBusy}
                onClick={() => void toggleWatch()}
              >
                {watchBusy ? (
                  <RefreshCw size={16} className="wu-spin" aria-hidden="true" />
                ) : watching ? (
                  <Check size={16} aria-hidden="true" />
                ) : (
                  <Eye size={16} aria-hidden="true" />
                )}
                {watchBusy
                  ? i18nText('Updating…')
                  : watching
                    ? i18nText('Watching')
                    : i18nText('Watch task')}
              </Button>
            )}
          </div>
          {linkCopied && (
            <span className="wu-visually-hidden" role="status">
              {i18nText('Link copied.')}
            </span>
          )}
        </div>
        {watchError && (
          <p role="alert">
            {i18nError(watchError)}{' '}
            {watching === undefined && (
              <button
                className="wu-text-button"
                type="button"
                onClick={() => setWatchRetry((value) => value + 1)}
              >
                {i18nText('Retry')}{' '}
              </button>
            )}
          </p>
        )}
        {linkToCopy && (
          <label className="wu-field-label">
            {i18nText('Task link')}{' '}
            <Input
              value={linkToCopy}
              readOnly
              autoFocus
              onFocus={(event) => event.currentTarget.select()}
            />
          </label>
        )}
        {onBack && (
          <button className="wu-text-button" type="button" onClick={onBack}>
            {i18nText('Back to previous task')}{' '}
          </button>
        )}
        {isCancelled && (
          <p className="wu-task-readonly-notice">
            {i18nText(
              'Cancelled tasks are read-only. Existing details and comments remain available.',
            )}
          </p>
        )}
        <dl className="wu-task-summary">
          <div>
            <dt>{i18nText('Column')}</dt>
            <dd>
              <Pill status={task.status} tone={task.status === 'Done' ? 'mint' : 'neutral'}>
                {currentColumn?.label ?? i18nLabel(task.status)}
              </Pill>
              {task.isBlocked && <Pill tone="red">{i18nText('Blocked')}</Pill>}
            </dd>
          </div>
          <div>
            <dt>{i18nText('Assignee')}</dt>
            <dd className="wu-person">
              {task.assigneeId && (
                <Avatar src={task.assigneeAvatarUrl} initials={task.initials} small />
              )}
              {task.person}
            </dd>
          </div>
          <div>
            <dt>{i18nText('Priority')}</dt>
            <dd>
              <TaskPriority priority={task.priority} />
            </dd>
          </div>
          <div>
            <dt>{i18nText('Due date')}</dt>
            <dd>{task.dueDate ? i18nLabel(formatTaskDue(task)) : i18nText('No due date')}</dd>
          </div>
        </dl>
        {projectSection}
        {hasFailedEdits && !busy && (
          <button className="wu-text-button" type="button" onClick={retryEdits}>
            {i18nText('Retry save')}{' '}
          </button>
        )}
        {(busy || (notice && !hasFailedEdits)) && (
          <p role="status">{busy ? i18nText('Saving changes…') : notice}</p>
        )}
        {editingTask && canControlTask ? (
          <section className="wu-column-form wu-task-editor">
            <div className="wu-panel-heading">
              <h3>{i18nText('Edit task')}</h3>
              <button
                className="wu-text-button"
                type="button"
                disabled={busy || hasFailedEdits}
                onClick={() => {
                  if (pending.current) return;

                  latestEdits.current = {};
                  setEditingTask(false);
                }}
              >
                {i18nText('Done editing')}{' '}
              </button>
            </div>
            <label className="wu-field-label">
              {i18nText('Title')}{' '}
              <Input
                name="title"
                defaultValue={task.title}
                placeholder={i18nText('e.g. Fix login form validation')}
                required
                maxLength={200}
                onBlur={(event) => saveFieldOnBlur(event, 'title', task.title)}
                onKeyDown={finishInputEdit}
              />
            </label>
            <label className="wu-field-label">
              {i18nText('Description')}{' '}
              <Textarea
                name="description"
                defaultValue={task.description}
                placeholder={i18nText('Describe what needs to change and why')}
                rows={3}
                onBlur={(event) => saveFieldOnBlur(event, 'description', task.description, true)}
              />
            </label>
            <label className="wu-field-label">
              {i18nText('Acceptance criteria')}{' '}
              <Textarea
                name="criteria"
                defaultValue={task.acceptanceCriteria ?? ''}
                placeholder={i18nText('e.g. Invalid passwords show a helpful error')}
                rows={3}
                onBlur={(event) =>
                  saveFieldOnBlur(event, 'acceptanceCriteria', task.acceptanceCriteria ?? '', true)
                }
              />
            </label>
            <label className="wu-field-label">
              {i18nText('Priority')}{' '}
              <Select
                name="priority"
                defaultValue={task.priority === 'None' ? '' : task.priority.toUpperCase()}
                onChange={(event) => save('priority', event.currentTarget.value || null)}
              >
                <option value="">{i18nText('No priority')}</option>
                {Object.entries(taskPriorities).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="wu-field-label">
              {i18nText('Due date')}{' '}
              <Input
                type="date"
                name="dueDate"
                min={today}
                max="9999-12-31"
                defaultValue={task.dueDate ?? ''}
                onChange={(event) => {
                  const field = event.currentTarget;

                  if (field.validity.valid) save('dueDate', field.value || null);
                  else field.reportValidity();
                }}
              />
            </label>
          </section>
        ) : (
          <section className="wu-drawer-section">
            <div className="wu-panel-heading">
              <h3>{i18nText('Description')}</h3>
            </div>
            <p className="wu-task-copy">{task.description || i18nText('No description yet.')}</p>
            <h3>{i18nText('Acceptance criteria')}</h3>
            <p className="wu-task-copy">
              {task.acceptanceCriteria || i18nText('No acceptance criteria yet.')}
            </p>
          </section>
        )}
        {canControlTask && !!destinations.length && (
          <section className="wu-drawer-section">
            <h3>{i18nText('Move task')}</h3>
            <label className="wu-field-label">
              {i18nText('Destination column')}{' '}
              <Select
                name="column"
                value={columnDraft ?? currentColumn?.id ?? ''}
                disabled={busy}
                onChange={(event) => {
                  const column = destinations.find((item) => item.id === event.currentTarget.value);

                  if (column) {
                    setColumnDraft(column.id);
                    void mutate('/transition', 'POST', { toStatus: column.status }).then(
                      (saved) => {
                        if (!saved) setColumnDraft(undefined);
                      },
                    );
                  }
                }}
              >
                <option value={currentColumn?.id ?? ''} disabled>
                  {currentColumn ? i18nLabel(currentColumn.label) : i18nText('Choose a column')}
                </option>
                {destinations.map((column) => (
                  <option key={column.id} value={column.id}>
                    {i18nLabel(column.label)}
                  </option>
                ))}
              </Select>
            </label>
          </section>
        )}
        <section className="wu-drawer-section">
          <h3>{i18nText('Assignee')}</h3>
          {locked ? (
            <p>
              {members.find((member) => member.userId === task.assigneeId)?.username ??
                (task.assigneeId ? 'Former member' : 'Unassigned')}
            </p>
          ) : (
            <label className="wu-field-label">
              {i18nText('Choose a member')}{' '}
              <Select
                name="member"
                value={assigneeDraft ?? task.assigneeId ?? ''}
                disabled={busy}
                onChange={(event) => {
                  void updateAssignee(event.currentTarget.value);
                }}
              >
                <option value="">{i18nText('Unassigned')}</option>
                {task.assigneeId &&
                  !members.some((member) => member.userId === task.assigneeId) && (
                    <option value={task.assigneeId}>{i18nText('Former member')}</option>
                  )}
                {members.map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.username}
                  </option>
                ))}
              </Select>
            </label>
          )}
        </section>
        <section className="wu-drawer-section">
          <h3>{i18nText('Blocker')}</h3>
          {locked ? (
            <p>
              {task.isBlocked ? task.blockedReason || i18nText('Blocked') : i18nText('No blocker')}
            </p>
          ) : task.isBlocked ? (
            <>
              <p>{task.blockedReason}</p>
              <button
                className="wu-button wu-button--secondary"
                disabled={busy}
                onClick={() => void mutate('/block', 'DELETE')}
              >
                {i18nText('Unblock task')}{' '}
              </button>
            </>
          ) : (
            <form
              className="wu-comment-form"
              onSubmit={async (event) => {
                event.preventDefault();

                const form = event.currentTarget;
                const reason = String(new FormData(form).get('reason')).trim();

                if (!reason || pending.current) return;

                if (await mutate('/block', 'POST', { reason })) {
                  form.reset();
                }
              }}
            >
              <label className="wu-field-label">
                {i18nText('Reason')}{' '}
                <Input
                  name="reason"
                  placeholder={i18nText('e.g. Waiting for API access')}
                  required
                />
              </label>
              <button className="wu-button wu-button--secondary" disabled={busy}>
                {i18nText('Block task')}{' '}
              </button>
            </form>
          )}
        </section>
        <section className="wu-drawer-section">
          <h3>{i18nText('Dependencies')}</h3>
          {dependencies.error ? (
            <p role="alert">
              {i18nText('Could not load dependencies.')}{' '}
              <button type="button" onClick={dependencies.retry}>
                {i18nText('Retry')}{' '}
              </button>
            </p>
          ) : !dependencies.items ? (
            <p role="status">{i18nText('Loading dependencies…')}</p>
          ) : !dependencies.items.length ? (
            <p className="wu-muted">{i18nText('No dependencies.')}</p>
          ) : (
            dependencies.items.map((item) => {
              const related = tasks.find((candidate) => candidate.id === item.dependsOnTaskId);

              return (
                <div key={item.id}>
                  {related ? (
                    <button
                      className="wu-text-button"
                      type="button"
                      onClick={() => openTask(related)}
                    >
                      {related.title}
                    </button>
                  ) : (
                    'Unavailable task'
                  )}
                  {!locked && (
                    <>
                      {' '}
                      <button
                        className="wu-text-button"
                        disabled={busy}
                        onClick={() => void mutate('/dependencies/' + item.id, 'DELETE')}
                      >
                        {i18nText('Remove')}{' '}
                      </button>
                    </>
                  )}
                </div>
              );
            })
          )}
          {!locked && (
            <label className="wu-field-label">
              {i18nText('Depends on')}{' '}
              <Select
                name="dependency"
                value=""
                disabled={busy}
                onChange={(event) =>
                  void mutate('/dependencies', 'POST', {
                    dependsOnTaskId: event.currentTarget.value,
                  })
                }
              >
                <option value="" disabled>
                  {i18nText('Select a task that must finish first')}{' '}
                </option>
                {tasks
                  .filter(
                    (item) =>
                      item.id !== task.id &&
                      !dependencies.items?.some((dep) => dep.dependsOnTaskId === item.id),
                  )
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {i18nLabel(item.title)}
                    </option>
                  ))}
              </Select>
            </label>
          )}
        </section>
        {!!files.length && (
          <section className="wu-drawer-section">
            <h3>{i18nText('Related files')}</h3>
            <ul className="wu-document-list">
              {files.map((file) => (
                <li key={file.id}>
                  <button className="wu-text-button" type="button" onClick={() => openFile(file)}>
                    {file.displayName}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section
          className="wu-drawer-section wu-task-comments"
          aria-labelledby="task-comments-title"
        >
          <div className="wu-panel-heading">
            <h3 id="task-comments-title">
              <MessageSquare size={16} aria-hidden="true" /> {i18nText('Comments')}
            </h3>
            {comments.items && <Pill>{comments.items.length}</Pill>}
          </div>
          {comments.error ? (
            <p role="alert">
              {i18nText('Could not load comments.')}{' '}
              <Button onClick={comments.retry}>{i18nText('Retry')}</Button>
            </p>
          ) : !comments.items ? (
            <p role="status">{i18nText('Loading comments…')}</p>
          ) : !comments.items.length ? (
            <p className="wu-muted">{i18nText('No comments yet.')}</p>
          ) : (
            <ul className="wu-task-comment-list">
              {comments.items.map((comment) => {
                const author =
                  members.find((member) => member.userId === comment.authorId)?.username ??
                  i18nText('Former member');

                return (
                  <li key={comment.id} className="wu-task-comment">
                    <Avatar
                      initials={author
                        .split(' ')
                        .map((part) => part[0])
                        .slice(0, 2)
                        .join('')}
                      small
                    />
                    <div className="wu-task-comment-body">
                      <header>
                        <strong>{author}</strong>
                        <time dateTime={comment.createdAt}>
                          {new Date(comment.createdAt).toLocaleString(getLocale())}
                        </time>
                      </header>
                      {!locked && editingComment === comment.id ? (
                        <form
                          onSubmit={async (event) => {
                            event.preventDefault();

                            const content = commentDraft.trim();

                            if (!content || busy) return;

                            if (
                              content === comment.content.trim() ||
                              (await mutate('/comments/' + comment.id, 'PATCH', { content }))
                            )
                              setEditingComment(undefined);
                          }}
                        >
                          <label className="wu-field-label">
                            {i18nText('Edit comment')}
                            <Textarea
                              autoFocus
                              value={commentDraft}
                              onChange={(event) => setCommentDraft(event.target.value)}
                              required
                              rows={3}
                              disabled={busy}
                            />
                          </label>
                          <div className="wu-task-comment-actions">
                            <Button disabled={busy} onClick={() => setEditingComment(undefined)}>
                              {i18nText('Cancel')}
                            </Button>
                            <Button
                              variant="primary"
                              type="submit"
                              disabled={busy || !commentDraft.trim()}
                            >
                              {i18nText('Save comment')}
                            </Button>
                          </div>
                        </form>
                      ) : (
                        <p>{comment.content}</p>
                      )}
                      {!locked &&
                        profileId === comment.authorId &&
                        editingComment !== comment.id && (
                          <div className="wu-task-comment-actions">
                            <Button
                              disabled={busy}
                              onClick={() => {
                                setCommentDraft(comment.content);
                                setEditingComment(comment.id);
                              }}
                            >
                              <Pencil size={14} aria-hidden="true" />
                              {i18nText('Edit comment')}
                            </Button>
                            <Button
                              variant="danger"
                              disabled={busy}
                              onClick={() => void mutate('/comments/' + comment.id, 'DELETE')}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                              {i18nText('Delete comment')}
                            </Button>
                          </div>
                        )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {!locked && (
            <form
              className="wu-comment-form"
              onSubmit={async (event) => {
                event.preventDefault();

                const content = newComment.trim();

                if (!content || pending.current) return;

                if (await mutate('/comments', 'POST', { content })) setNewComment('');
              }}
            >
              <label className="wu-field-label">
                {i18nText('Add a comment')}
                <Textarea
                  name="content"
                  rows={3}
                  value={newComment}
                  onChange={(event) => setNewComment(event.target.value)}
                  placeholder={i18nText('Share an update')}
                  aria-required="true"
                  disabled={busy}
                />
              </label>
              <div className="wu-task-comment-actions">
                <Button variant="primary" type="submit" disabled={busy || !newComment.trim()}>
                  <Send size={14} aria-hidden="true" />
                  {i18nText('Post comment')}
                </Button>
              </div>
            </form>
          )}
        </section>
        {canDelete &&
          !locked &&
          (confirmDelete ? (
            <section className="wu-drawer-section" aria-label={i18nText('Confirm deletion')}>
              <h3>
                {i18nText('Delete “')}
                {task.title}”?
              </h3>
              <p>{i18nText('This removes the task from the workspace board and backlog.')}</p>
              <div className="wu-modal-actions">
                <Button variant="secondary" type="button" onClick={() => setConfirmDelete(false)}>
                  {i18nText('Cancel')}{' '}
                </Button>
                <Button
                  variant="danger"
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    if (await mutate('', 'DELETE')) onClose();
                  }}
                >
                  {i18nText('Confirm task deletion')}{' '}
                </Button>
              </div>
            </section>
          ) : (
            <Button variant="danger" disabled={busy} onClick={() => setConfirmDelete(true)}>
              <Trash2 size={14} aria-hidden="true" />
              {i18nText('Delete task')}
            </Button>
          ))}
      </div>
    </Drawer>
  );
}
