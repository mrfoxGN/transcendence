import { i18nError, i18nLabel, i18nText } from '../../../shared/i18n/ui';
import { Button, Input } from '../../../shared/ui';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Select } from '../../../shared/controls/Select';
import { EmptyState, Panel, TaskTable } from '../components';
import { TaskFacets, emptyFacets, matchesTaskFacets, type Facets } from '../TaskFacets';
import type { AddTaskButton, PageHeading, Task } from '../types';
import { jsonRequest, useWorkspaceCollection, workspaceRequest } from '../workspace-api';
import { isOpenTask } from '../workspace-calendar';
import { statusCodes } from '../workspace-tasks';

type BacklogView = {
  sort: 'manual' | 'priority' | 'due';
  mine: boolean;
  blocked: boolean;
  search: string;
  facets: Facets;
};

type SavedView = { name: string; view: BacklogView };

const defaultView: BacklogView = {
  sort: 'manual',
  mine: false,
  blocked: false,
  search: '',
  facets: emptyFacets,
};
const presets: SavedView[] = [
  { name: 'All backlog tasks', view: defaultView },
  { name: 'My work', view: { ...defaultView, mine: true } },
  { name: 'Blocked', view: { ...defaultView, blocked: true } },
];
const priorityOrder: Record<string, number> = { Urgent: 0, High: 1, Medium: 2, Low: 3 };

function readView(key: string): BacklogView {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null');

    return { ...defaultView, ...data?.view };
  } catch {
    return defaultView;
  }
}

type BacklogPageProps = {
  pageHeading: PageHeading;
  storageKey: string;
  viewsPath: string;
  token: string | null;
  tasks: Task[];
  profileId: string;
  today: string;
  nextSevenDaysEnd: string;
  setSelectedTask: (task: Task) => void;
  onAddTask: () => void;
  addTaskButton: AddTaskButton;
  readOnly?: boolean;
};

export function BacklogPage({
  pageHeading,
  storageKey,
  viewsPath,
  token,
  tasks,
  profileId,
  today,
  nextSevenDaysEnd,
  setSelectedTask,
  onAddTask,
  addTaskButton,
  readOnly = false,
}: BacklogPageProps) {
  useLanguage();

  const [view, setView] = useState(() => readView(storageKey));
  const savedViews = useWorkspaceCollection<SavedView>(viewsPath, token);
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [viewName, setViewName] = useState('');
  const [storageError, setStorageError] = useState(false);

  const update = (patch: Partial<BacklogView>) => setView((current) => ({ ...current, ...patch }));

  useEffect(() => {
    if (!profileId) return;

    try {
      localStorage.setItem(storageKey, JSON.stringify({ view }));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [profileId, storageKey, view]);

  const query = view.search.trim().toLowerCase();
  const backlogTasks = tasks
    .filter(
      (task) =>
        (task.status === 'Backlog' || statusCodes[task.status] === 'BACKLOG') &&
        (!view.mine || (task.assigneeId === profileId && isOpenTask(task))) &&
        (!view.blocked || (task.isBlocked && isOpenTask(task))) &&
        (task.title.toLowerCase().includes(query) || task.taskKey?.toLowerCase().includes(query)) &&
        matchesTaskFacets(task, view.facets, today, nextSevenDaysEnd),
    )
    .sort((a, b) => {
      if (view.sort === 'priority')
        return (priorityOrder[a.priority] ?? 4) - (priorityOrder[b.priority] ?? 4);

      if (view.sort === 'due')
        return (a.dueDate ?? '9999-99-99').localeCompare(b.dueDate ?? '9999-99-99');

      return (a.position ?? 0) - (b.position ?? 0);
    });
  const views = [...(savedViews.items ?? []), ...presets];
  const activeView = views.findIndex((item) => {
    const { facets, ...configuration } = item.view;

    return (
      Object.entries(configuration).every(
        ([key, value]) => view[key as keyof BacklogView] === value,
      ) &&
      facets.assignee === view.facets.assignee &&
      facets.priority === view.facets.priority &&
      facets.due === view.facets.due
    );
  });
  const hasFilters = !!(
    view.search ||
    view.mine ||
    view.blocked ||
    Object.values(view.facets).some(Boolean)
  );

  function clearFilters() {
    update({ ...defaultView, sort: view.sort });
  }

  return (
    <>
      {pageHeading(addTaskButton())}
      <Panel className="wu-list-panel">
        <div className="wu-task-toolbar wu-list-toolbar">
          <Select
            className="wu-select"
            aria-label={i18nText('Backlog view')}
            value={activeView < 0 ? '' : activeView}
            onChange={(event) => update(views[Number(event.currentTarget.value)].view)}
          >
            <option value="" disabled>
              {i18nText('Custom view')}{' '}
            </option>
            {views.map((item, index) => (
              <option key={index} value={index}>
                {index < presets.length ? i18nLabel(item.name) : item.name}
              </option>
            ))}
          </Select>
          <label className="wu-list-search">
            <Search size={16} aria-hidden="true" />
            <Input
              type="search"
              aria-label={i18nText('Search backlog tasks')}
              placeholder={i18nText('Search by title or task ID')}
              maxLength={200}
              value={view.search}
              onChange={(event) => update({ search: event.currentTarget.value })}
            />
          </label>
          <Select
            className="wu-select"
            aria-label={i18nText('Sort tasks')}
            value={view.sort}
            onChange={(event) => update({ sort: event.currentTarget.value as BacklogView['sort'] })}
          >
            <option value="manual">{i18nText('Manual rank')}</option>
            <option value="priority">{i18nText('Highest priority')}</option>
            <option value="due">{i18nText('Earliest due date')}</option>
          </Select>
          <TaskFacets tasks={tasks} value={view.facets} onChange={(facets) => update({ facets })} />
          {hasFilters && (
            <button className="wu-text-button" type="button" onClick={clearFilters}>
              {i18nText('Clear filters')}{' '}
            </button>
          )}
          <button
            className="wu-text-button"
            type="button"
            aria-expanded={showSaveForm}
            disabled={saving || !savedViews.items}
            onClick={() => {
              setSaveError('');
              setShowSaveForm((value) => !value);
            }}
          >
            {i18nText('Save view')}{' '}
          </button>
          <span className="wu-task-toolbar-counts" role="status">
            {backlogTasks.length} {backlogTasks.length === 1 ? i18nText('task') : i18nText('tasks')}
          </span>
        </div>
        {showSaveForm && (
          <form
            className="wu-list-toolbar"
            onSubmit={async (event) => {
              event.preventDefault();

              const name = viewName.trim();

              if (!name || saving || !token) return;

              setSaving(true);
              setSaveError('');

              try {
                const response = await workspaceRequest(
                  viewsPath,
                  token,
                  jsonRequest('POST', { name, view }),
                );

                savedViews.setItems((await response.json()) as SavedView[]);
                setViewName('');
                setShowSaveForm(false);
              } catch (error) {
                setSaveError(
                  error instanceof Error ? error.message : 'Could not save the view. Try again.',
                );
              } finally {
                setSaving(false);
              }
            }}
          >
            <label className="wu-list-search">
              <Input
                aria-label={i18nText('View name')}
                placeholder={i18nText('View name')}
                maxLength={60}
                required
                autoFocus
                value={viewName}
                onChange={(event) => setViewName(event.currentTarget.value)}
              />
            </label>
            <Button variant="secondary" type="submit" disabled={saving}>
              {saving ? i18nText('Saving…') : i18nText('Save')}
            </Button>
          </form>
        )}
        {saveError && <p role="alert">{i18nError(saveError)}</p>}
        {savedViews.error && (
          <p role="alert">
            {i18nText('Could not load saved views.')}{' '}
            <button className="wu-text-button" type="button" onClick={savedViews.retry}>
              {i18nText('Try again')}{' '}
            </button>
          </p>
        )}
        {storageError && (
          <p role="alert">{i18nText('This browser could not remember your current filters.')}</p>
        )}
        {backlogTasks.length > 0 ? (
          <TaskTable items={backlogTasks} onSelect={setSelectedTask} />
        ) : readOnly && !hasFilters ? (
          <p className="wu-muted">{i18nText('No tasks in this backlog.')}</p>
        ) : (
          <EmptyState
            title={i18nText('No matching tasks')}
            detail={
              hasFilters
                ? i18nText('Change your filters to see more tasks.')
                : i18nText('Add a task to your backlog.')
            }
            action={hasFilters ? i18nText('Clear filters') : i18nText('Add a task')}
            onAction={hasFilters ? clearFilters : onAddTask}
          />
        )}
      </Panel>
    </>
  );
}
