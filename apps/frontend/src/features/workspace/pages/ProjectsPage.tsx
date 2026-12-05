import Grid from '@mui/material/Grid';
import { useFeedbackToast } from '../../../shared/notifications/ToastProvider';
import { i18nError, i18nLabel, i18nText } from '../../../shared/i18n/ui';
import { Button, FormField, IconButton, Input } from '../../../shared/ui';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { ArrowLeft, Pin, Plus } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Select } from '../../../shared/controls/Select';
import { IllustratedEmptyState } from '../../../shared/illustrations/EmptyIllustration';
import { Panel, Pill } from '../components';
import { projectAppearance } from '../project-appearance';
import type { PageHeading, Task } from '../types';
import { useProjectPins } from '../useProjectPins';
import { jsonRequest, workspaceRequest } from '../workspace-api';
import { calendarDate, formatCalendarDate } from '../workspace-calendar';
import {
  linkProjectTask,
  projectStatusLabels,
  type Milestone,
  type Project,
  type ProjectProgress,
  type ProjectTask,
} from '../workspace-projects';
import { statusLabels, type Member } from '../workspace-tasks';
import { ActionMenu, Drawer, LoadingPanel } from '../WorkspaceControls';
import './projects.css';

type Editor = { kind: 'project'; item?: Project } | { kind: 'milestone'; item?: Milestone };

type Removal = { name: string; path: string; project: boolean };

function targetLabel(date: string | null) {
  return date
    ? formatCalendarDate(date, { month: 'short', day: 'numeric', year: 'numeric' })
    : i18nText('No target date');
}

function Progress({ progress, label }: { progress: ProjectProgress; label: string }) {
  useLanguage();

  return (
    <span className="wu-project-progress">
      <progress aria-label={label} max={progress.total || 1} value={progress.done} />
      <span>
        {progress.total
          ? progress.done + i18nText(' of ') + progress.total + i18nText(' tasks done')
          : i18nText('No tasks counted toward progress')}
      </span>
    </span>
  );
}

function TaskList({
  tasks,
  onOpenTask,
}: {
  tasks: ProjectTask[];
  onOpenTask: (id: string) => void;
}) {
  useLanguage();

  if (!tasks.length) return <p className="wu-muted">{i18nText('No linked tasks.')}</p>;

  return (
    <ul className="wu-project-task-list">
      {tasks.map((task) => (
        <li key={task.id}>
          <button type="button" className="wu-project-task" onClick={() => onOpenTask(task.id)}>
            <span>
              {task.taskNumber ? (
                <small>
                  {i18nText('TASK-')}
                  {task.taskNumber}
                </small>
              ) : null}
              <strong>{task.title}</strong>
            </span>
            <Pill status={task.status}>{i18nLabel(statusLabels[task.status])}</Pill>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function ProjectsPage({
  pageHeading,
  projects,
  failed,
  retry,
  projectId,
  onProject,
  onOpenTask,
  tasks,
  members,
  profileId,
  workspaceOwner,
  workspaceId,
  path,
  token,
  today = calendarDate(new Date(), 'Africa/Casablanca'),
  readOnly,
}: {
  pageHeading: PageHeading;
  projects?: Project[];
  failed: boolean;
  retry: () => void;
  projectId: string | null;
  onProject: (id?: string) => void;
  onOpenTask: (id: string) => void;
  tasks: Task[];
  members: Member[];
  profileId: string;
  workspaceOwner: boolean;
  workspaceId: string;
  path: string;
  token: string | null;
  today?: string;
  readOnly: boolean;
}) {
  useLanguage();

  const { pinnedIds, togglePin } = useProjectPins(workspaceId, profileId);
  const [pinNotice, setPinNotice] = useState('');

  function pinButton(item: Project) {
    const pinned = pinnedIds.includes(item.id);

    return (
      <IconButton
        type="button"
        className="wu-project-pin-toggle"
        aria-label={(pinned ? 'Unpin ' : 'Pin ') + item.name}
        aria-pressed={pinned}
        title={pinned ? i18nText('Unpin from Home') : i18nText('Pin to Home')}
        onClick={() => {
          togglePin(item.id);
          setPinNotice(item.name + (pinned ? ' unpinned.' : ' pinned to Home.'));
        }}
      >
        <Pin
          size={16}
          strokeWidth={1.75}
          fill={pinned ? 'currentColor' : 'none'}
          aria-hidden="true"
        />
      </IconButton>
    );
  }

  const [editor, setEditor] = useState<Editor>();
  const [removal, setRemoval] = useState<Removal>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useFeedbackToast(error === 'Enter a name.' ? '' : error);

  const [taskSelection, setTaskSelection] = useState('');
  const [milestoneSelection, setMilestoneSelection] = useState('');
  const saving = useRef(false);
  const project = projects?.find((item) => item.id === projectId);
  const canManageProject =
    !readOnly && !!project && (workspaceOwner || project.ownerId === profileId);
  const linked = new Set(projects?.flatMap((item) => item.tasks.map((task) => task.id)));
  const available = tasks.filter((task) => !linked.has(task.id));

  const owner = (id: string | null) =>
    members.find((member) => member.userId === id)?.username ??
    (id ? i18nText('Workspace member') : i18nText('Unassigned'));

  async function perform(action: () => Promise<void>) {
    if (readOnly || saving.current || !token) return;

    saving.current = true;
    setBusy(true);
    setError('');

    try {
      await action();
      retry();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save the change.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function edit(next: Editor) {
    setError('');
    setEditor(next);
  }

  function remove(next: Removal) {
    setError('');
    setRemoval(next);
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!editor) return;

    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('name') ?? '').trim();

    if (!name) {
      setError('Enter a name.');

      return;
    }

    const targetDateValue = fields.get('targetDate');
    const targetDate =
      typeof targetDateValue === 'string' && targetDateValue ? targetDateValue : null;

    if (targetDate && targetDate < today && targetDate !== editor.item?.targetDate) {
      setError('Target date cannot be in the past.');

      return;
    }

    const common = { name, targetDate };
    const isProject = editor.kind === 'project';

    if (!isProject && !project) return;

    const route = isProject ? path : path + '/' + project?.id + '/milestones';
    const body = isProject
      ? { ...common, status: fields.get('status'), ownerId: fields.get('ownerId') || null }
      : common;

    void perform(async () => {
      await workspaceRequest(
        route + (editor.item ? '/' + editor.item.id : ''),
        token,
        jsonRequest(editor.item ? 'PUT' : 'POST', body),
      );
      setEditor(undefined);
    });
  }

  return (
    <>
      <span className="wu-visually-hidden" role="status">
        {i18nLabel(pinNotice)}
      </span>
      {pageHeading(
        !readOnly && (!projectId || canManageProject) && (
          <Button
            type="button"
            variant="primary"
            className="wu-button--with-icon"
            disabled={busy}
            onClick={() => edit({ kind: project ? 'milestone' : 'project' })}
          >
            <Plus size={16} aria-hidden="true" />
            {project ? i18nText('New milestone') : i18nText('New project')}
          </Button>
        ),
      )}
      {failed ? (
        <Panel className="wu-project-panel">
          <p role="alert">
            {i18nText('Could not load projects.')}{' '}
            <button className="wu-text-button" type="button" onClick={retry}>
              {i18nText('Try again')}{' '}
            </button>
          </p>
        </Panel>
      ) : !projects ? (
        <LoadingPanel label={i18nText('Loading projects')} />
      ) : projectId ? (
        <>
          <button
            className="wu-text-button wu-project-back"
            type="button"
            onClick={() => onProject()}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            {i18nText('All projects')}{' '}
          </button>
          {project ? (
            <>
              <Panel className="wu-project-panel wu-project-overview">
                <div className="wu-panel-heading">
                  <h2>{project.name}</h2>
                  <div className="wu-project-actions">
                    {pinButton(project)}
                    <Pill tone={project.status === 'completed' ? 'green' : 'blue'}>
                      {i18nLabel(projectStatusLabels[project.status])}
                    </Pill>
                    {!readOnly && project.ownerId === null && (
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busy}
                        onClick={() =>
                          void perform(async () => {
                            await workspaceRequest(
                              path + '/' + project.id,
                              token,
                              jsonRequest('PUT', {
                                name: project.name,
                                status: project.status,
                                targetDate: project.targetDate,
                                ownerId: profileId,
                              }),
                            );
                          })
                        }
                      >
                        {i18nText('Claim project')}
                      </Button>
                    )}
                    {canManageProject && (
                      <ActionMenu
                        label={i18nText('Project actions')}
                        actions={[
                          {
                            get label() {
                              return i18nText('Edit project');
                            },
                            disabled: busy,
                            run: () => edit({ kind: 'project', item: project }),
                          },
                          {
                            get label() {
                              return i18nText('Delete project');
                            },
                            disabled: busy,
                            run: () =>
                              remove({
                                name: project.name,
                                path: path + '/' + project.id,
                                project: true,
                              }),
                          },
                        ]}
                      />
                    )}
                  </div>
                </div>
                <p className="wu-muted">
                  {i18nText('Owner')} {owner(project.ownerId)} · {targetLabel(project.targetDate)}
                </p>
                <Progress progress={project.progress} label={i18nText('Project progress')} />
                <p className="wu-muted">
                  {i18nText('Progress counts linked tasks and excludes cancelled tasks.')}{' '}
                </p>
              </Panel>
              {canManageProject && !!available.length && (
                <Panel className="wu-project-panel">
                  <h2>{i18nText('Link a task')}</h2>
                  <form
                    className="wu-project-link-form"
                    onSubmit={(event) => {
                      event.preventDefault();

                      if (!taskSelection) return;

                      void perform(async () => {
                        const milestoneId =
                          project.milestones.find((item) => item.id === milestoneSelection)?.id ??
                          null;

                        await linkProjectTask(
                          path,
                          token,
                          taskSelection,
                          project.id,
                          milestoneId,
                          true,
                        );
                        setTaskSelection('');
                      });
                    }}
                  >
                    <label className="wu-field-label">
                      {i18nText('Task')}{' '}
                      <Select
                        required
                        value={taskSelection}
                        onChange={(event) => setTaskSelection(event.target.value)}
                      >
                        <option value="">{i18nText('Choose an ungrouped task')}</option>
                        {available.map((task) => (
                          <option key={task.id} value={task.id}>
                            {task.taskKey ? task.taskKey + ' · ' : ''}
                            {task.title}
                          </option>
                        ))}
                      </Select>
                    </label>
                    {!!project.milestones.length && (
                      <label className="wu-field-label">
                        {i18nText('Milestone')}{' '}
                        <Select
                          value={milestoneSelection}
                          onChange={(event) => setMilestoneSelection(event.target.value)}
                        >
                          <option value="">{i18nText('No milestone')}</option>
                          {project.milestones.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </Select>
                      </label>
                    )}
                    <Button type="submit" variant="secondary" disabled={busy || !taskSelection}>
                      {i18nText('Link task')}{' '}
                    </Button>
                  </form>
                </Panel>
              )}
              {!editor && !removal && error && (
                <p role={error === 'Enter a name.' ? 'alert' : undefined}>{i18nError(error)}</p>
              )}
              <Panel className="wu-project-panel">
                <h2>{i18nText('Milestones')}</h2>
                {!project.milestones.length && (
                  <IllustratedEmptyState
                    compact
                    kind="calendar"
                    title={i18nText('No milestones yet')}
                    detail={i18nText('Set a target date for the next stage of this project.')}
                  />
                )}
                {project.milestones.map((item) => (
                  <section key={item.id} className="wu-project-milestone">
                    <div className="wu-panel-heading">
                      <div>
                        <h3>{item.name}</h3>
                        <p>{targetLabel(item.targetDate)}</p>
                      </div>
                      {canManageProject && (
                        <ActionMenu
                          label={i18nText('Actions for') + ' ' + item.name}
                          actions={[
                            {
                              get label() {
                                return i18nText('Edit milestone');
                              },
                              disabled: busy,
                              run: () => edit({ kind: 'milestone', item }),
                            },
                            {
                              get label() {
                                return i18nText('Delete milestone');
                              },
                              disabled: busy,
                              run: () =>
                                remove({
                                  name: item.name,
                                  path: path + '/' + project.id + '/milestones/' + item.id,
                                  project: false,
                                }),
                            },
                          ]}
                        />
                      )}
                    </div>
                    <Progress progress={item.progress} label={item.name + i18nText('progress')} />
                    <TaskList
                      tasks={project.tasks.filter((task) => task.milestoneId === item.id)}
                      onOpenTask={onOpenTask}
                    />
                  </section>
                ))}
              </Panel>
              <Panel className="wu-project-panel">
                <h2>{i18nText('Tasks without a milestone')}</h2>
                <TaskList
                  tasks={project.tasks.filter((task) => !task.milestoneId)}
                  onOpenTask={onOpenTask}
                />
              </Panel>
            </>
          ) : (
            <Panel className="wu-project-panel">
              <p role="status">{i18nText('This project is unavailable.')}</p>
            </Panel>
          )}
        </>
      ) : projects.length ? (
        <Grid
          component="ul"
          container
          columns={{
            xs: 1,
            sm: Math.min(projects.length, 2),
            md: Math.min(projects.length, 3),
            lg: Math.min(projects.length, 4),
          }}
          spacing="12px"
          className="wu-project-grid"
          data-mui-layout="projects"
        >
          {projects.map((item) => (
            <Grid component="li" size={1} key={item.id}>
              <button
                type="button"
                className="wu-panel wu-project-card wu-project-folder"
                style={projectAppearance(item.id)}
                onClick={() => onProject(item.id)}
              >
                <span className="wu-folder-cover" aria-hidden="true" />
                <span className="wu-folder-front">
                  <span className="wu-project-card-heading">
                    <strong>{item.name}</strong>
                  </span>
                  <span className="wu-folder-subtitle">
                    {i18nLabel(projectStatusLabels[item.status])} · {item.milestones.length}{' '}
                    {item.milestones.length === 1 ? i18nText('milestone') : i18nText('milestones')}
                  </span>
                  <span className="wu-folder-stats">
                    <span>
                      <strong>{item.progress.total.toString().padStart(2, '0')}</strong>
                      <span>{i18nText('tasks')}</span>
                    </span>
                    <span>
                      <strong>
                        {item.progress.total
                          ? Math.round((item.progress.done / item.progress.total) * 100)
                          : 0}
                        %
                      </strong>
                      <span>{i18nText('complete')}</span>
                    </span>
                  </span>
                  <progress
                    value={item.progress.done}
                    max={item.progress.total || 1}
                    aria-label={item.name + i18nText('completion')}
                    aria-valuetext={
                      item.progress.done + ' of ' + item.progress.total + ' tasks done'
                    }
                  />
                </span>
              </button>
              {pinButton(item)}
            </Grid>
          ))}
        </Grid>
      ) : (
        <Panel className="wu-project-panel">
          <IllustratedEmptyState
            kind="projects"
            title={i18nText('No projects yet')}
            detail={i18nText('Group related tasks and milestones in a project.')}
            action={!readOnly ? i18nText('Create project') : undefined}
            onAction={() => edit({ kind: 'project' })}
          />
        </Panel>
      )}
      {!readOnly && editor && (
        <Drawer
          title={
            editor.kind === 'project'
              ? editor.item
                ? i18nText('Edit project')
                : i18nText('New project')
              : editor.item
                ? i18nText('Edit milestone')
                : i18nText('New milestone')
          }
          closeDisabled={busy}
          onClose={() => setEditor(undefined)}
        >
          <form className="wu-project-form" onSubmit={save}>
            <FormField label={i18nText('Name')} htmlFor="project-name">
              <Input
                name="name"
                required
                maxLength={120}
                defaultValue={editor.item?.name}
                placeholder={
                  editor.kind === 'project'
                    ? i18nText('e.g. Workspace onboarding')
                    : i18nText('e.g. Release candidate')
                }
              />
            </FormField>
            <FormField label={i18nText('Target date')} htmlFor="project-target-date">
              <Input
                name="targetDate"
                type="date"
                min={
                  editor.item?.targetDate && editor.item.targetDate < today
                    ? editor.item.targetDate
                    : today
                }
                max="9999-12-31"
                defaultValue={editor.item?.targetDate ?? ''}
              />
            </FormField>
            {editor.kind === 'project' && (
              <>
                <label className="wu-field-label">
                  {i18nText('Owner')}{' '}
                  <Select
                    name="ownerId"
                    defaultValue={editor.item ? (editor.item.ownerId ?? '') : profileId}
                  >
                    <option value="">{i18nText('Unassigned')}</option>
                    {members
                      .filter((member) => workspaceOwner || member.userId === profileId)
                      .map((member) => (
                        <option key={member.userId} value={member.userId}>
                          {member.username}
                        </option>
                      ))}
                  </Select>
                </label>
                <label className="wu-field-label">
                  {i18nText('Status')}{' '}
                  <Select name="status" defaultValue={editor.item?.status ?? 'planned'}>
                    {Object.entries(projectStatusLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </label>
              </>
            )}
            {error && (
              <p role={error === 'Enter a name.' ? 'alert' : undefined}>{i18nError(error)}</p>
            )}
            <Button type="submit" variant="primary" disabled={busy}>
              {busy
                ? i18nText('Saving…')
                : editor.item
                  ? i18nText('Save changes')
                  : i18nText('Create ') + editor.kind}
            </Button>
          </form>
        </Drawer>
      )}
      {!readOnly && removal && (
        <Drawer
          title={i18nText('Delete ') + removal.name + '?'}
          confirmation
          closeDisabled={busy}
          onClose={() => setRemoval(undefined)}
        >
          <p>
            {removal.project
              ? i18nText('Its tasks will remain in the workspace as ungrouped tasks.')
              : i18nText('Its tasks will stay in the project without a milestone.')}
          </p>
          {error && (
            <p role={error === 'Enter a name.' ? 'alert' : undefined}>{i18nError(error)}</p>
          )}
          <div className="wu-modal-actions">
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => setRemoval(undefined)}
            >
              {i18nText('Cancel')}{' '}
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={busy}
              onClick={() =>
                void perform(async () => {
                  await workspaceRequest(removal.path, token, { method: 'DELETE' });
                  setRemoval(undefined);

                  if (removal.project) onProject();
                })
              }
            >
              {i18nText('Delete')}{' '}
            </Button>
          </div>
        </Drawer>
      )}
    </>
  );
}
