import { isCurrentSession } from './auth/session-identity';
import { useFriendRequestNotices } from './workspace/useFriendRequestNotices';
import { useFeedbackToast, useToasts } from '../shared/notifications/ToastProvider';
import { ToastViewport } from '../shared/notifications/ToastViewport';
import { i18nError, i18nLabel, i18nText } from '../shared/i18n/ui';
import { Button, IconButton, Input, Textarea } from '../shared/ui';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Select } from '../shared/controls/Select';
import { useLanguage } from '../shared/i18n/LanguageProvider';
import { IllustratedEmptyState } from '../shared/illustrations/EmptyIllustration';
import { sessionKey, signOut } from './auth/session';
import { cacheDeviceTheme, readDeviceTheme, useDeviceTheme } from './auth/theme-cache';
import './workspace-app.css';
import { MessageToast } from './workspace/MessageToast';
import { NotificationInbox } from './workspace/NotificationInbox';
import { ProfileMenu } from './workspace/ProfileMenu';
import { TaskDetails } from './workspace/TaskDetails';
import { TaskFacets, emptyFacets, matchesTaskFacets } from './workspace/TaskFacets';
import { TaskProjectField } from './workspace/TaskProjectField';
import { WorkspaceCommand } from './workspace/WorkspaceCommand';
import { Drawer, LoadingPanel } from './workspace/WorkspaceControls';
import { WorkspaceSwitcher } from './workspace/WorkspaceSwitcher';
import { ActivityPage, type ActivityEvent } from './workspace/pages/ActivityPage';
import { AnalyticsPage } from './workspace/pages/AnalyticsPage';
import { BacklogPage } from './workspace/pages/BacklogPage';
import { BoardPage } from './workspace/pages/BoardPage';
import { ChatPage } from './workspace/pages/ChatPage';
import { FilesPage } from './workspace/pages/FilesPage';
import { GithubPage } from './workspace/pages/GithubPage';
import { HomePage } from './workspace/pages/HomePage';
import { NotesPage } from './workspace/pages/NotesPage';
import type { PersonalProfile, Theme } from './workspace/pages/PersonalSettings';
import { ProjectsPage } from './workspace/pages/ProjectsPage';
import { SettingsPage, type WorkspaceProfile } from './workspace/pages/SettingsPage';
import { TeamPage, type TeamInvitation } from './workspace/pages/TeamPage';
import { homeFilters } from './workspace/previewData';
import type { PageKey, Task } from './workspace/types';
import { useWorkspaceHistory } from './workspace/useWorkspaceHistory';
import {
  WorkspaceRequestError,
  jsonRequest,
  useWorkspaceCollection,
  workspaceRequest,
  type WorkspaceFile,
} from './workspace/workspace-api';
import {
  addCalendarDays,
  calendarDate,
  isDueInNextSevenDays,
  nextSevenDaysLabel,
} from './workspace/workspace-calendar';
import { useWorkspaceChat } from './workspace/workspace-chat';
import { rememberWorkspace } from './workspace/workspace-history';
import { workspaceIcons } from './workspace/workspace-icons';
import { useWorkspaceSync } from './workspace/workspace-sync';
import './workspace/workspace-navigation.css';
import type { Project } from './workspace/workspace-projects';
import {
  loadBoard,
  canTransition,
  statusCodes,
  taskPriorities,
  type BoardColumnConfig,
  type Member,
} from './workspace/workspace-tasks';

const navigationItems: { key: PageKey; label: string; icon: typeof workspaceIcons.home }[] = [
  { key: 'home', label: 'Home', icon: workspaceIcons.home },
  {
    key: 'projects',
    get label() {
      return i18nText('Projects');
    },
    icon: workspaceIcons.projects,
  },
  {
    key: 'backlog',
    get label() {
      return i18nText('Backlog');
    },
    icon: workspaceIcons.backlog,
  },
  {
    key: 'board',
    get label() {
      return i18nText('Board');
    },
    icon: workspaceIcons.board,
  },
  {
    key: 'github',
    get label() {
      return i18nText('GitHub');
    },
    icon: workspaceIcons.github,
  },
  {
    key: 'activity',
    get label() {
      return i18nText('Activity');
    },
    icon: workspaceIcons.activity,
  },
  {
    key: 'team',
    get label() {
      return i18nText('Team');
    },
    icon: workspaceIcons.team,
  },
  {
    key: 'chat',
    get label() {
      return i18nText('Chat');
    },
    icon: workspaceIcons.chat,
  },
  {
    key: 'files',
    get label() {
      return i18nText('Files');
    },
    icon: workspaceIcons.files,
  },
  {
    key: 'notes',
    get label() {
      return i18nText('Notes');
    },
    icon: workspaceIcons.notes,
  },
  {
    key: 'analytics',
    get label() {
      return i18nText('Analytics');
    },
    icon: workspaceIcons.analytics,
  },
  {
    key: 'settings',
    get label() {
      return i18nText('Settings');
    },
    icon: workspaceIcons.settings,
  },
];

function getPageFromUrl(): PageKey {
  const value = new URLSearchParams(window.location.search).get('page');

  return navigationItems.some((item) => item.key === value) ? (value as PageKey) : 'home';
}

function getChatThreadFromUrl() {
  return location.hash.startsWith('#dm-') ? location.hash.slice(4) : 'team';
}

export function WorkspaceApp({ workspaceId }: { workspaceId: string }) {
  const { language, direction, t, formatNumber } = useLanguage();
  const navigation = navigationItems.map((item) => ({ ...item, label: t(item.key) }));
  const [sidebarPreference, setSidebarPreference] = useState(() =>
    localStorage.getItem('devup-sidebar'),
  );
  const [compactSidebar, setCompactSidebar] = useState(
    () => matchMedia('(max-width: 980px)').matches,
  );
  const sidebarCollapsed =
    sidebarPreference === null ? compactSidebar : sidebarPreference === 'collapsed';

  useEffect(() => {
    const query = matchMedia('(max-width: 980px)');

    const sync = () => setCompactSidebar(query.matches);

    query.addEventListener('change', sync);
    sync();

    return () => query.removeEventListener('change', sync);
  }, []);

  function toggleSidebar() {
    const preference = sidebarCollapsed ? 'expanded' : 'collapsed';

    setSidebarPreference(preference);
    localStorage.setItem('devup-sidebar', preference);
  }

  const token = sessionStorage.getItem(sessionKey);
  const [page, setPage] = useState<PageKey>(getPageFromUrl);
  const workspaceHistory = useWorkspaceHistory(workspaceId);
  const previousPage = useRef(page);

  useEffect(() => {
    if (previousPage.current !== page) {
      previousPage.current = page;
      document.getElementById('main')?.focus({ preventScroll: true });
    }
  }, [page]);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  useEffect(() => {
    if (!mobileSidebarOpen) return;

    const sidebar = document.getElementById('workspace-sidebar');

    const focusables = () =>
      Array.from(
        sidebar?.querySelectorAll<HTMLElement>(
          'a[href],button:not(:disabled),input,select,[tabindex="0"]',
        ) ?? [],
      ).filter(
        (item) => item.getClientRects().length && getComputedStyle(item).visibility !== 'hidden',
      );

    const focusTimer = window.setTimeout(() => focusables()[0]?.focus(), 0);

    const close = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open],:popover-open')) return;

      if (event.key === 'Escape') setMobileSidebarOpen(false);

      if (event.key === 'Tab') {
        const items = focusables();
        const first = items[0];
        const last = items[items.length - 1];

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };

    window.addEventListener('keydown', close);

    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', close);
      document.querySelector<HTMLElement>('.wu-mobile-nav-toggle')?.focus();
    };
  }, [mobileSidebarOpen]);

  const [settingsSection, setSettingsSection] = useState(location.hash);
  const [projectSection, setProjectSection] = useState(() => location.hash.slice(1));
  const themeSaving = useRef(false);
  const { theme, resolvedTheme } = useDeviceTheme();
  const [workspace, setWorkspace] = useState<WorkspaceProfile>();
  const [workspaceError, setWorkspaceError] = useState('');
  const [workspaceAttempt, setWorkspaceAttempt] = useState(0);
  const workspaceName = workspace?.name ?? 'Workspace';
  const [profile, setProfile] = useState<PersonalProfile>(() => ({
    id: '',
    username: 'Workspace member',
    email: '',
    theme: readDeviceTheme(),
  }));
  const {
    id: profileId,
    username: profileName,
    email: profileEmail,
    avatarUrl: profileAvatar,
  } = profile;
  const archived = !!workspace?.archivedAt;
  const [chatThread, setChatThread] = useState(getChatThreadFromUrl);
  const chat = useWorkspaceChat(
    workspaceId,
    workspace ? token : null,
    page === 'chat' ? chatThread : null,
    profileId,
  );
  const [board, setBoard] = useState<Awaited<ReturnType<typeof loadBoard>>>();
  const [boardError, setBoardError] = useState('');
  const [boardAttempt, setBoardAttempt] = useState(0);
  const [taskSaving, setTaskSaving] = useState(false);
  const submittingModal = useRef(false);
  const [taskError, setTaskError] = useState('');
  const [columnError, setColumnError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [filter, setFilter] = useState('All tasks');
  const [facets, setFacets] = useState(emptyFacets);
  const [homeFilter, setHomeFilter] = useState(homeFilters[0]);
  const [selectedTaskId, setSelectedTaskId] = useState(() =>
    new URLSearchParams(location.search).get('task'),
  );
  const [modal, setModal] = useState<'task' | 'invite' | null>(null);
  const { notify, dismiss: dismissToast } = useToasts();

  useFriendRequestNotices(token, profileId, () => {
    navigate('chat', 'people-received');
    window.dispatchEvent(new Event('devup:open-people'));
  });
  useFeedbackToast(columnError);
  useFeedbackToast(taskError);

  const [inviteDelivery, setInviteDelivery] = useState<TeamInvitation>();
  const workspacePath = 'workspaces/' + encodeURIComponent(workspaceId);

  useWorkspaceSync(workspacePath, !!token, () => {
    setBoardAttempt((value) => value + 1);
    setWorkspaceAttempt((value) => value + 1);
  });

  const filePath = workspacePath + '/files';
  const workspaceFiles = useWorkspaceCollection<WorkspaceFile>(filePath, token);
  const members = useWorkspaceCollection<Member>(workspacePath + '/members', token);
  const projectsPath = workspacePath + '/projects';
  const projects = useWorkspaceCollection<Project>(
    projectsPath,
    page === 'projects' || page === 'home' || page === 'analytics' || selectedTaskId ? token : null,
  );
  const invitations = useWorkspaceCollection<TeamInvitation>(
    workspacePath + '/invitations',
    page === 'team' && workspace?.ownerId === profileId ? token : null,
  );
  const recentActivity = useWorkspaceCollection<ActivityEvent>(
    workspacePath + '/activities?limit=5',
    token,
  );

  const tasks = useMemo(
    () =>
      (board?.tasks ?? []).map((task) => {
        const member = members.items?.find((person) => person.userId === task.assigneeId);

        return member
          ? {
              ...task,
              person: member.username,
              assigneeAvatarUrl: member.avatarUrl,
              initials: member.username.slice(0, 2).toUpperCase(),
            }
          : task;
      }),
    [board, members.items],
  );

  const backlogTasks = useMemo(
    () =>
      (board?.backlogTasks ?? []).map((task) => {
        const member = members.items?.find((person) => person.userId === task.assigneeId);

        return member
          ? {
              ...task,
              person: member.username,
              assigneeAvatarUrl: member.avatarUrl,
              initials: member.username.slice(0, 2).toUpperCase(),
            }
          : task;
      }),
    [board, members.items],
  );

  const allTasks = useMemo(() => [...tasks, ...backlogTasks], [tasks, backlogTasks]);

  const columns = board?.columns ?? [];
  const boardColumns = board?.boardColumns ?? [];
  const selectedTask = allTasks.find(
    (task) =>
      task.id === selectedTaskId ||
      (selectedTaskId && task.taskKey === selectedTaskId.toUpperCase()),
  );
  const [analyticsPeriod, setAnalyticsPeriod] = useState('Last 30 days');

  useEffect(() => {
    if (!token) {
      signOut(true);

      return;
    }

    const controller = new AbortController();

    void fetch('/api/auth/profile', {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!isCurrentSession(token)) return;

        if (response.status === 401) {
          signOut(true);

          return;
        }

        if (!response.ok) return;

        const profile = (await response.json()) as PersonalProfile;

        if (!controller.signal.aborted && isCurrentSession(token)) {
          setProfile(profile);
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, [token]);

  useEffect(() => {
    if (!token) return;

    const controller = new AbortController();

    void workspaceRequest(workspacePath, token, { signal: controller.signal })
      .then((response) => response.json() as Promise<WorkspaceProfile>)
      .then((result) => {
        if (!controller.signal.aborted && isCurrentSession(token)) {
          setWorkspace(result);
          setWorkspaceError('');
        }
      })
      .catch((error) => {
        if (controller.signal.aborted || !isCurrentSession(token)) return;

        if (error instanceof WorkspaceRequestError && [403, 404].includes(error.status)) {
          window.location.replace('/workspaces');
          return;
        }

        if (!workspace) setWorkspaceError(error.message);
      });

    return () => controller.abort();
  }, [token, workspacePath, workspaceAttempt]);

  useEffect(() => {
    if (workspace && !archived) rememberWorkspace(profileId, workspaceId);
  }, [profileId, workspaceId, workspace, archived]);

  useEffect(() => {
    if (archived) setModal(null);
  }, [archived]);

  useEffect(() => {
    const refresh = () => setWorkspaceAttempt((current) => current + 1);

    window.addEventListener('devup:workspace-archived', refresh);
    window.addEventListener('focus', refresh);

    return () => {
      window.removeEventListener('devup:workspace-archived', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  useEffect(() => {
    if (!token) return;

    const controller = new AbortController();

    void loadBoard(workspacePath, token, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setBoard(result);
          setBoardError('');
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted && !board) setBoardError(error.message);
      });

    return () => controller.abort();
  }, [workspacePath, token, boardAttempt]);

  useEffect(() => {
    if (boardAttempt > 0) projects.retry();
  }, [boardAttempt]);

  useEffect(() => {
    document.title = `${navigation.find((item) => item.key === page)?.label ?? 'Home'} · DevUP`;

    const onPop = () => {
      setPage(getPageFromUrl());
      setSettingsSection(location.hash);
      setProjectSection(location.hash.slice(1));
      setChatThread(getChatThreadFromUrl());
      setSelectedTaskId(new URLSearchParams(location.search).get('task'));
    };

    window.addEventListener('popstate', onPop);

    return () => window.removeEventListener('popstate', onPop);
  }, [page, language]);

  const pageLabel = navigation.find((item) => item.key === page)?.label ?? 'Home';
  const reportingTimeZone =
    workspace?.reportingTimeZone ?? board?.reportingTimeZone ?? 'Africa/Casablanca';
  const [calendarNow, setCalendarNow] = useState(() => new Date());

  useEffect(() => {
    const refresh = () => setCalendarNow(new Date());

    const interval = window.setInterval(refresh, 60_000);

    window.addEventListener('focus', refresh);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  const today = calendarDate(calendarNow, reportingTimeZone);
  const nextSevenDaysEnd = addCalendarDays(today, 7);

  const filteredTasks = useMemo(() => {
    let result = tasks;

    if (filter === 'My tasks') result = result.filter((task) => task.assigneeId === profileId);

    if (filter === nextSevenDaysLabel)
      result = result.filter((task) => isDueInNextSevenDays(task, today, nextSevenDaysEnd));

    if (filter === 'Blocked')
      result = result.filter((task) => task.isBlocked && task.status !== 'Done');

    return result.filter((task) => matchesTaskFacets(task, facets, today, nextSevenDaysEnd));
  }, [filter, facets, tasks, profileId, today, nextSevenDaysEnd]);

  const taskFacets = <TaskFacets tasks={tasks} value={facets} onChange={setFacets} />;

  function navigate(next: PageKey, section = '') {
    setMobileSidebarOpen(false);
    setPage(next);

    if (next === 'settings') setSettingsSection(section ? '#' + section : '');

    if (next === 'projects') setProjectSection(section);

    setFilter('All tasks');

    if (section === 'board-review') setFacets(emptyFacets);

    const url = new URL(window.location.href);

    url.searchParams.set('page', next);
    url.searchParams.delete('task');
    setSelectedTaskId(null);
    url.hash = section;
    workspaceHistory.push(
      { page: next, ...(next === 'files' && selectedTaskId ? { fromTask: selectedTaskId } : {}) },
      url,
    );

    if (next === 'chat') setChatThread(getChatThreadFromUrl());
  }

  async function submitTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (archived || submittingModal.current || taskSaving || !token) return;

    const form = new FormData(event.currentTarget);
    const title = String(form.get('title') ?? '').trim();

    if (!title) {
      setTaskError('Enter a task title.');

      return;
    }

    submittingModal.current = true;
    setTaskSaving(true);
    setTaskError('');

    try {
      await workspaceRequest(
        workspacePath + '/tasks',
        token,
        jsonRequest('POST', {
          title,
          description: form.get('description') ? String(form.get('description')) : undefined,
          assigneeId: form.get('assigneeId') || undefined,
          priority: form.get('priority') || undefined,
          dueDate: form.get('dueDate') || undefined,
        }),
      );
      setBoardAttempt((value) => value + 1);
      recentActivity.retry();
      setModal(null);
      notify({ kind: 'success', message: 'Task added to the backlog.' });
    } catch (error) {
      setTaskError(
        error instanceof WorkspaceRequestError
          ? error.message
          : 'Could not create the task. Try again.',
      );
    } finally {
      submittingModal.current = false;
      setTaskSaving(false);
    }
  }

  async function moveBoardTask(
    id: string,
    column: BoardColumnConfig,
    placement: 'before' | 'after' | 'end',
    anchorTaskId?: string,
  ) {
    const task = allTasks.find((item) => item.id === id);

    if (archived || !task || statusCodes[task.status] === 'CANCELLED' || taskSaving || !token)
      return false;

    if (
      (task.assigneeId && task.assigneeId !== profileId && workspace?.ownerId !== profileId) ||
      (statusCodes[task.status] !== column.status &&
        (task.isBlocked || !canTransition(task.status, column.label)))
    )
      return false;

    setTaskSaving(true);
    setColumnError('');

    try {
      const currentStatusCode = statusCodes[task.status];
      const targetStatusCode = column.status;

      if (currentStatusCode === targetStatusCode) {
        const columnTasks = tasks
          .filter((item) => item.id !== id && statusCodes[item.status] === targetStatusCode)
          .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
        let targetPosition: number;

        if (placement === 'before' && anchorTaskId) {
          const anchorIndex = columnTasks.findIndex((t) => t.id === anchorTaskId);

          targetPosition = anchorIndex >= 0 ? (columnTasks[anchorIndex].position ?? 0) : 0;
        } else if (placement === 'after' && anchorTaskId) {
          const anchorIndex = columnTasks.findIndex((t) => t.id === anchorTaskId);

          targetPosition = anchorIndex >= 0 ? (columnTasks[anchorIndex].position ?? 0) + 1 : 0;
        } else {
          targetPosition = columnTasks.length
            ? (columnTasks[columnTasks.length - 1].position ?? 0) + 1
            : 0;
        }

        if (targetPosition !== task.position) {
          await workspaceRequest(
            'tasks/' + id,
            token,
            jsonRequest('PATCH', { position: targetPosition }),
          );
        }
      } else {
        await workspaceRequest(
          'tasks/' + id + '/transition',
          token,
          jsonRequest('POST', {
            toStatus: column.status,
          }),
        );

        if (column.status !== 'CANCELLED' && (placement || anchorTaskId)) {
          const columnTasks = tasks
            .filter((item) => item.id !== id && statusCodes[item.status] === targetStatusCode)
            .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
          let targetPosition: number;

          if (placement === 'before' && anchorTaskId) {
            const anchorIndex = columnTasks.findIndex((t) => t.id === anchorTaskId);

            targetPosition = anchorIndex >= 0 ? (columnTasks[anchorIndex].position ?? 0) : 0;
          } else if (placement === 'after' && anchorTaskId) {
            const anchorIndex = columnTasks.findIndex((t) => t.id === anchorTaskId);

            targetPosition = anchorIndex >= 0 ? (columnTasks[anchorIndex].position ?? 0) + 1 : 0;
          } else {
            targetPosition = columnTasks.length
              ? (columnTasks[columnTasks.length - 1].position ?? 0) + 1
              : 0;
          }

          await workspaceRequest(
            'tasks/' + id,
            token,
            jsonRequest('PATCH', { position: targetPosition }),
          ).catch(() => {});
        }

        notify({
          kind: 'success',
          message: i18nText('Moved “{v0}” to {v1}.', {
            v0: task.title,
            v1: i18nLabel(column.label),
          }),
        });
        recentActivity.retry();
      }

      return true;
    } catch (error) {
      setColumnError(
        `Could not move “${task.title}” to ${i18nLabel(column.label)}. ${error instanceof Error ? error.message : 'Try again.'}`,
      );

      return false;
    } finally {
      setBoardAttempt((value) => value + 1);
      setTaskSaving(false);
    }
  }

  function openTaskForm() {
    if (archived) return;

    setTaskError('');
    setModal('task');
  }

  async function logout() {
    if (loggingOut || !token) return;

    setLoggingOut(true);

    try {
      await workspaceRequest('auth/logout', token, { method: 'POST' });
      signOut();
    } catch {
      notify({
        id: 'logout-error',
        kind: 'error',
        message: 'Could not log out. Try again.',
        version: String(Date.now()),
      });
      setLoggingOut(false);
    }
  }

  function openSettings(section = '') {
    document.getElementById('wu-profile-menu')?.hidePopover();
    navigate('settings', section);
  }

  async function saveTheme(theme: Theme) {
    if (!token || !profileId || themeSaving.current) return false;

    themeSaving.current = true;

    try {
      await workspaceRequest('users/' + profileId, token, jsonRequest('PATCH', { theme }));
      cacheDeviceTheme(theme);
      dismissToast('theme-error', false);
      setProfile((current) => ({ ...current, theme }));

      return true;
    } catch {
      notify({
        id: 'theme-error',
        kind: 'error',
        message: 'Could not save the theme. Try again.',
        version: String(Date.now()),
        actions: [{ label: 'Try again', primary: true, run: () => saveTheme(theme) }],
      });

      return false;
    } finally {
      themeSaving.current = false;
    }
  }

  async function submitInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (archived || submittingModal.current || taskSaving || !token) return;

    const identifier = String(new FormData(event.currentTarget).get('identifier')).trim();

    if (!identifier) return;

    const invitationPayload = identifier.includes('@')
      ? { invitedEmail: identifier }
      : { invitedUsername: identifier };

    submittingModal.current = true;
    setTaskSaving(true);
    setTaskError('');

    try {
      const response = await workspaceRequest(
        workspacePath + '/invitations',
        token,
        jsonRequest('POST', invitationPayload),
      );

      setInviteDelivery((await response.json()) as TeamInvitation);
      invitations.retry();
      setModal(null);
    } catch (error) {
      switch (error instanceof WorkspaceRequestError ? error.message : '') {
        case 'Pending invitation already exists':
          setTaskError(
            'This user already has a pending invitation. You can revoke it from the Team page if needed.',
          );
          break;
        case 'User is already a workspace member':
          setTaskError(
            'This person is already a workspace member. You can find them in the Team list.',
          );
          break;
        default:
          setTaskError(
            error instanceof WorkspaceRequestError
              ? error.message
              : 'Could not create the invitation. Try again.',
          );
      }
    } finally {
      submittingModal.current = false;
      setTaskSaving(false);
    }
  }

  function addTaskButton(label = 'New task') {
    if (archived) return null;

    return (
      <Button
        variant="primary"
        className="wu-button--with-icon"
        type="button"
        onClick={() => openTaskForm()}
      >
        <Plus size={15} aria-hidden="true" />
        {i18nLabel(label)}
      </Button>
    );
  }

  function pageHeading(action?: ReactNode) {
    return (
      <header className="wu-page-heading" dir={direction} lang={language}>
        <div className="wu-page-heading-copy">
          <h1>{pageLabel}</h1>
        </div>
        {action && <div className="wu-page-action">{action}</div>}
      </header>
    );
  }

  function setSelectedTask(task: Task | null) {
    const url = new URL(location.href);

    if (task) url.searchParams.set('task', task.taskKey ?? task.id);
    else url.searchParams.delete('task');

    history.replaceState({ ...history.state, page }, '', url);
    setSelectedTaskId(task?.id ?? null);
  }

  function openRelatedTask(task: Task) {
    const url = new URL(location.href);

    url.searchParams.set('task', task.taskKey ?? task.id);
    workspaceHistory.push({ page, fromTask: selectedTaskId }, url);
    setSelectedTaskId(task.id);
  }

  function openTaskById(id: string) {
    const url = new URL(location.href);

    url.searchParams.set('task', id);
    history.replaceState({ ...history.state, page }, '', url);
    setSelectedTaskId(id);
  }

  function openActivityResource(event: ActivityEvent) {
    if (event.resourceType === 'task') {
      const task = allTasks.find((item) => item.id === event.resourceId);

      if (task) {
        setSelectedTask(task);

        return true;
      }

      if (event.resourceId && event.resourceState === 'available') {
        openTaskById(event.resourceId);
        setBoardAttempt((value) => value + 1);

        return true;
      }

      notify({ kind: 'warning', message: 'This task is unavailable.' });

      return false;
    }

    if (!event.resourceId) return false;

    switch (event.resourceType) {
      case 'workspace_file':
        navigate('files', 'file-' + event.resourceId);
        break;
      case 'note':
        navigate('notes', 'note-' + event.resourceId);
        break;
      case 'github':
        navigate('github');
        break;
      case 'board_settings':
        navigate('settings', 'board');
        break;
      case 'workspace_archive':
        navigate('settings', 'archive');
        break;
      case 'workspace_membership':
      case 'workspace_access':
      case 'workspace_invitation':
        navigate('team');
        break;
      default:
        return false;
    }

    return true;
  }

  function renderPage() {
    if (!workspace)
      return (
        <>
          {pageHeading()}
          {workspaceError ? (
            <IllustratedEmptyState
              kind={
                /access|private|permission/i.test(workspaceError)
                  ? 'restricted'
                  : /offline|connection/i.test(workspaceError)
                    ? 'offline'
                    : 'error'
              }
              title={
                /access|private|permission/i.test(workspaceError)
                  ? i18nText('This space is private')
                  : /offline|connection/i.test(workspaceError)
                    ? i18nText('You’re offline')
                    : i18nText('Could not load this workspace')
              }
              detail={workspaceError}
              action={
                /access|private|permission/i.test(workspaceError)
                  ? i18nText('Back to workspaces')
                  : i18nText('Try again')
              }
              onAction={() => {
                if (/access|private|permission/i.test(workspaceError))
                  location.assign('/workspaces');
                else {
                  setWorkspaceError('');
                  setWorkspaceAttempt((value) => value + 1);
                }
              }}
            />
          ) : (
            <LoadingPanel label={i18nText('Checking workspace access')} />
          )}
        </>
      );

    if (['home', 'board', 'backlog', 'analytics'].includes(page) && !board) {
      return (
        <>
          {pageHeading()}
          {boardError ? (
            <p role="alert">
              {i18nError(boardError)}{' '}
              <button
                type="button"
                className="wu-text-button"
                onClick={() => {
                  setBoardError('');
                  setBoardAttempt((value) => value + 1);
                }}
              >
                {i18nText('Try again')}{' '}
              </button>
            </p>
          ) : (
            <LoadingPanel label={i18nText('Loading workspace tasks')} />
          )}
        </>
      );
    }

    switch (page) {
      case 'projects': {
        const projectId = projectSection.startsWith('project-')
          ? projectSection.slice('project-'.length)
          : null;

        return (
          <ProjectsPage
            key={(projectId ?? 'list') + (archived ? '-archived' : '')}
            pageHeading={pageHeading}
            projects={projects.items}
            failed={projects.error}
            retry={projects.retry}
            projectId={projectId}
            onProject={(id) => navigate('projects', id ? 'project-' + id : '')}
            onOpenTask={openTaskById}
            tasks={tasks}
            members={members.items ?? []}
            profileId={profileId}
            workspaceOwner={workspace.ownerId === profileId}
            workspaceId={workspaceId}
            path={projectsPath}
            token={token}
            today={today}
            readOnly={archived}
          />
        );
      }
      case 'home':
        return (
          <HomePage
            pageHeading={pageHeading}
            columns={columns}
            tasks={tasks}
            today={today}
            reportingTimeZone={reportingTimeZone}
            profileId={profileId}
            members={members.items ?? []}
            projects={projects.items}
            recentActivity={recentActivity}
            openActivityResource={openActivityResource}
            workspaceId={workspaceId}
            projectsError={projects.error}
            retryProjects={projects.retry}
            homeFilter={homeFilter}
            setHomeFilter={setHomeFilter}
            navigate={navigate}
            recentFiles={workspaceFiles.items}
            filesError={workspaceFiles.error}
            retryFiles={workspaceFiles.retry}
            setSelectedTask={setSelectedTask}
            addTaskButton={addTaskButton}
          />
        );
      case 'backlog':
        return (
          <BacklogPage
            readOnly={archived}
            key={workspaceId + ':' + profileId}
            pageHeading={pageHeading}
            storageKey={'devup:backlog:' + workspaceId + ':' + profileId}
            viewsPath={workspacePath + '/backlog-views'}
            token={token}
            tasks={backlogTasks}
            profileId={profileId}
            today={today}
            nextSevenDaysEnd={nextSevenDaysEnd}
            setSelectedTask={setSelectedTask}
            onAddTask={openTaskForm}
            addTaskButton={addTaskButton}
          />
        );
      case 'board':
        return (
          <BoardPage
            key={archived ? 'archived' : 'active'}
            readOnly={archived}
            pageHeading={pageHeading}
            facets={taskFacets}
            filter={filter}
            setFilter={setFilter}
            filteredTasks={filteredTasks}
            activeCount={board?.activeCount ?? 0}
            activeWipLimit={board?.activeWipLimit ?? 0}
            columns={boardColumns}
            allTasks={tasks}
            backlogTasks={backlogTasks}
            error={columnError}
            onMoveTask={moveBoardTask}
            canMoveTask={(task) =>
              !taskSaving &&
              (workspace?.ownerId === profileId ||
                !task.assigneeId ||
                task.assigneeId === profileId)
            }
            movingTask={taskSaving}
            setSelectedTask={setSelectedTask}
            addTaskButton={addTaskButton}
          />
        );
      case 'github':
        return (
          <GithubPage
            pageHeading={pageHeading}
            path={workspacePath + '/github'}
            workspaceId={workspaceId}
            token={token}
            owner={!archived && workspace.ownerId === profileId}
          />
        );
      case 'activity':
        return (
          <ActivityPage
            pageHeading={pageHeading}
            path={workspacePath}
            token={token}
            members={members.items ?? []}
            openResource={openActivityResource}
            canAudit={workspace.ownerId === profileId}
            today={today}
            timeZone={reportingTimeZone}
          />
        );
      case 'team':
        return (
          <TeamPage
            key={archived ? 'archived' : 'active'}
            pageHeading={pageHeading}
            workspaceName={workspaceName}
            archived={archived}
            members={members.items}
            loadError={members.error}
            retry={members.retry}
            onMessage={async (person) => {
              const id = await chat.openConversation(person.userId, person.username);
              navigate('chat', 'dm-' + id);
            }}
            invitations={invitations}
            delivery={inviteDelivery}
            onDelivery={setInviteDelivery}
            refreshWorkspace={() => {
              setWorkspaceAttempt((current) => current + 1);
              setBoardAttempt((current) => current + 1);
            }}
            path={workspacePath}
            token={token}
            profileId={profileId}
            onInvite={() => {
              setTaskError('');
              setModal('invite');
            }}
          />
        );
      case 'chat':
        return (
          token && (
            <ChatPage
              token={token}
              key={profileId + ':' + workspaceId}
              workspaceId={workspaceId}
              workspaceName={workspace.name}
              chat={chat}
              selected={chatThread}
              setSelected={setChatThread}
              profileId={profileId}
              profileName={profileName}
              roster={members.items ?? []}
              workspaceArchived={archived}
            />
          )
        );
      case 'files':
        return (
          <FilesPage
            key={location.hash + (archived ? '-archived' : '')}
            pageHeading={pageHeading}
            path={filePath}
            token={token}
            files={workspaceFiles.items}
            readOnly={archived}
            members={members.items ?? []}
            owner={workspace.ownerId === profileId}
            profileId={profileId}
            onBackToTask={history.state?.fromTask ? () => history.back() : undefined}
            onUpload={(file) => {
              workspaceFiles.setItems((current) => [file, ...(current ?? [])]);
              recentActivity.retry();
            }}
            onRename={(updated) => {
              workspaceFiles.setItems((current) =>
                current?.map((file) => (file.id === updated.id ? updated : file)),
              );
              recentActivity.retry();
            }}
            onDelete={(id) => {
              workspaceFiles.setItems((current) => current?.filter((file) => file.id !== id));
              recentActivity.retry();
            }}
            onOpenTask={openTaskById}
          />
        );
      case 'notes':
        return (
          <NotesPage
            key={archived ? 'archived' : 'active'}
            pageHeading={pageHeading}
            path={workspacePath + '/notes'}
            token={token}
            readOnly={archived}
            owner={workspace.ownerId === profileId}
            profileId={profileId}
            members={members.items ?? []}
            tasks={tasks}
            onOpenTask={openTaskById}
          />
        );
      case 'analytics':
        return (
          <AnalyticsPage
            pageHeading={pageHeading}
            analyticsPeriod={analyticsPeriod}
            setAnalyticsPeriod={setAnalyticsPeriod}
            today={today}
            reportingTimeZone={reportingTimeZone}
            tasks={allTasks}
            projects={projects.items}
            members={members.items ?? []}
            projectError={projects.error}
            retryProjects={projects.retry}
            activeWipLimit={board?.activeWipLimit ?? 0}
            path={workspacePath + '/analytics'}
            token={token}
            onOpenTask={openTaskById}
            refreshKey={boardAttempt}
          />
        );
      case 'settings':
        return (
          <SettingsPage
            initialTab={
              (
                {
                  general: 'General',
                  access: 'Access',
                  board: 'Board settings',
                  integrations: 'Integrations',
                  archive: 'Archive',
                  profile: 'Profile',
                  security: 'Security',
                  appearance: 'Appearance',
                  notifications: 'Notifications',
                } as Record<string, string>
              )[settingsSection.slice(1)] ?? 'General'
            }
            onSectionChange={(section) => setSettingsSection('#' + section)}
            pageHeading={pageHeading}
            workspace={workspace}
            ownerName={members.items?.find((member) => member.isOwner)?.username}
            profile={{ ...profile, theme }}
            token={token}
            path={workspacePath}
            navigate={navigate}
            onWorkspace={(next) => {
              setWorkspace(next);
              setWorkspaceAttempt((current) => current + 1);
            }}
            onBoard={() => setBoardAttempt((value) => value + 1)}
            onProfile={(next) => {
              setProfile((current) => ({ ...next, theme: current.theme }));
              members.retry();
            }}
            onTheme={saveTheme}
          />
        );
    }
  }

  return (
    <div
      className={page === 'chat' ? 'workspace-app workspace-app--chat' : 'workspace-app'}
      data-sidebar={sidebarCollapsed ? 'collapsed' : 'expanded'}
      data-mobile-sidebar={mobileSidebarOpen ? 'open' : 'closed'}
      dir={direction}
      lang={language}
      data-theme={resolvedTheme}
    >
      {mobileSidebarOpen && (
        <button
          className="wu-sidebar-backdrop"
          aria-label={t('closeNavigation')}
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}
      <aside className="wu-sidebar" id="workspace-sidebar">
        <div className="wu-sidebar-header">
          <a className="wu-brand" href="/" aria-label={t('brandHome')}>
            <img src="/devup.svg" alt="" width="30" height="30" />
            <strong>{i18nText('DevUP')}</strong>
          </a>
          <IconButton
            className="wu-sidebar-toggle"
            type="button"
            aria-controls="workspace-sidebar"
            aria-expanded={!sidebarCollapsed}
            aria-label={sidebarCollapsed ? t('expandSidebar') : t('collapseSidebar')}
            title={sidebarCollapsed ? t('expandSidebar') : t('collapseSidebar')}
            onClick={() => {
              if (matchMedia('(max-width:680px)').matches) setMobileSidebarOpen(false);
              else toggleSidebar();
            }}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen size={17} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={17} aria-hidden="true" />
            )}
          </IconButton>
        </div>
        <div className="wu-sidebar-search">
          <WorkspaceCommand
            pages={navigation}
            tasks={allTasks}
            disabled={!!(!workspace || (!archived && modal) || selectedTask)}
            onNavigate={navigate}
            onOpenTask={(task) => {
              setMobileSidebarOpen(false);
              setSelectedTask(task);
            }}
          />
        </div>
        <nav className="wu-nav" aria-label={t('navigation')}>
          {navigation.map((item) => {
            const Icon = item.icon;

            return (
              <button
                key={item.key}
                type="button"
                aria-label={
                  item.key === 'chat' && chat.unreadTotal > 0
                    ? t('chatUnread', { count: formatNumber(chat.unreadTotal) })
                    : i18nLabel(item.label)
                }
                data-nav-tooltip={item.label}
                className={`wu-nav-item${page === item.key ? ' is-active' : ''}`}
                aria-current={page === item.key ? 'page' : undefined}
                onClick={() => navigate(item.key)}
              >
                <Icon size={17} />
                <span>{i18nLabel(item.label)}</span>
                {item.key === 'chat' && chat.unreadTotal > 0 && (
                  <b aria-hidden="true">{chat.unreadTotal > 99 ? '99+' : chat.unreadTotal}</b>
                )}
              </button>
            );
          })}
        </nav>
        <div className="wu-sidebar-workspace">
          <WorkspaceSwitcher
            workspaceId={workspaceId}
            workspaceName={workspaceName}
            token={token}
            profileId={profileId}
          />
        </div>
      </aside>
      <div className="wu-main">
        <header className="wu-topbar">
          <div className="wu-page-navigation">
            <IconButton
              className="wu-mobile-nav-toggle"
              type="button"
              aria-label={t('openNavigation')}
              aria-controls="workspace-sidebar"
              aria-expanded={mobileSidebarOpen}
              onClick={() => setMobileSidebarOpen(true)}
            >
              <PanelLeftOpen size={18} aria-hidden="true" />
            </IconButton>
            <div className="wu-history-controls" role="group" aria-label={t('history')}>
              <IconButton
                type="button"
                aria-label={t('back')}
                title={t('back')}
                disabled={!workspaceHistory.canBack}
                onClick={() => history.back()}
              >
                <ArrowLeft size={17} aria-hidden="true" />
              </IconButton>
              <IconButton
                type="button"
                aria-label={t('forward')}
                title={t('forward')}
                disabled={!workspaceHistory.canForward}
                onClick={() => history.forward()}
              >
                <ArrowRight size={17} aria-hidden="true" />
              </IconButton>
            </div>
            <nav className="wu-breadcrumbs" aria-label={t('breadcrumb')}>
              <button type="button" onClick={() => navigate('home')} title={workspaceName}>
                {workspaceName}
              </button>
              <ChevronRight size={13} aria-hidden="true" />
              {page === 'projects' && projectSection.startsWith('project-') ? (
                <>
                  <button type="button" onClick={() => navigate('projects')}>
                    {t('projects')}
                  </button>
                  <ChevronRight size={13} aria-hidden="true" />
                  <span aria-current="page">
                    {projects.items?.find((project) => project.id === projectSection.slice(8))
                      ?.name ?? t('project')}
                  </span>
                </>
              ) : (
                <span aria-current="page">{pageLabel}</span>
              )}
            </nav>
          </div>
          <div className="wu-top-actions">
            <NotificationInbox
              token={token}
              workspaceId={workspaceId}
              showBadge={profile.notificationBadge}
            />
            <ProfileMenu
              profileId={profileId}
              profileName={profileName}
              profileEmail={profileEmail}
              profileAvatar={profileAvatar}
              theme={theme}
              loggingOut={loggingOut}
              onSettings={() => openSettings('profile')}
              onLogout={logout}
              onTheme={saveTheme}
            />
          </div>
        </header>
        <main
          className={
            page === 'chat'
              ? 'wu-page wu-page--chat'
              : page === 'settings'
                ? 'wu-page wu-page--settings'
                : 'wu-page'
          }
          id="main"
          tabIndex={-1}
          dir="ltr"
          lang={language}
          data-archived={archived || undefined}
          aria-label={pageLabel}
        >
          {archived && (
            <div className="wu-archive-banner" role="status">
              <Archive size={17} aria-hidden="true" />
              <span>{t('archived')}</span>
              {workspace?.ownerId === profileId &&
                (page !== 'settings' || settingsSection !== '#archive') && (
                  <button
                    className="wu-text-button"
                    type="button"
                    onClick={() => navigate('settings', 'archive')}
                  >
                    {t('restoreOptions')}
                  </button>
                )}
            </div>
          )}
          {renderPage()}
        </main>
      </div>
      {workspace && selectedTask && (
        <TaskDetails
          key={selectedTask.id + (archived ? '-archived' : '')}
          task={selectedTask}
          tasks={allTasks}
          members={members.items ?? []}
          readOnly={archived}
          canDelete={workspace.ownerId === profileId}
          projectSection={
            <TaskProjectField
              taskId={selectedTask.id}
              projects={projects.items}
              error={projects.error}
              retry={projects.retry}
              path={projectsPath}
              token={token}
              profileId={profileId}
              workspaceOwner={workspace.ownerId === profileId}
              readOnly={archived || statusCodes[selectedTask.status] === 'CANCELLED'}
              openProject={(id) => navigate('projects', 'project-' + id)}
            />
          }
          token={token}
          profileId={profileId}
          today={today}
          onClose={() => setSelectedTask(null)}
          onChange={() => setBoardAttempt((value) => value + 1)}
          files={(workspaceFiles.items ?? []).filter((file) => file.taskId === selectedTask.id)}
          openTask={openRelatedTask}
          openFile={(file) => navigate('files', 'file-' + file.id)}
          onBack={history.state?.fromTask ? () => history.back() : undefined}
        />
      )}
      {!archived && modal && (
        <Drawer
          variant="modal"
          className="wu-workspace-form-modal"
          closeDisabled={taskSaving}
          onClose={() => setModal(null)}
          title={modal === 'task' ? i18nText('Create a task') : i18nText('Invite a team member')}
          description={
            modal === 'task'
              ? i18nText('Add a piece of work to the workspace backlog.')
              : i18nText('Send an invitation to collaborate in this workspace.')
          }
        >
          {modal === 'task' ? (
            <form onSubmit={submitTask}>
              <label className="wu-field-label">
                {i18nText('Task title')}{' '}
                <Input
                  autoFocus
                  name="title"
                  placeholder={i18nText('What needs to get done?')}
                  required
                  maxLength={200}
                  readOnly={taskSaving}
                />
              </label>
              <label className="wu-field-label">
                {i18nText('Description')}{' '}
                <Textarea
                  name="description"
                  rows={3}
                  placeholder={i18nText('Add details for your team')}
                  readOnly={taskSaving}
                />
              </label>
              <div className="wu-task-create-fields">
                <label className="wu-field-label">
                  {i18nText('Assignee')}{' '}
                  <Select name="assigneeId" disabled={taskSaving}>
                    <option value="">{i18nText('Unassigned')}</option>
                    {(members.items ?? [])
                      .filter(
                        (member) => workspace?.ownerId === profileId || member.userId === profileId,
                      )
                      .map((member) => (
                        <option key={member.userId} value={member.userId}>
                          {member.username}
                        </option>
                      ))}
                  </Select>
                </label>
                <label className="wu-field-label">
                  {i18nText('Priority')}{' '}
                  <Select name="priority" disabled={taskSaving}>
                    <option value="">{i18nText('No priority')}</option>
                    {Object.entries(taskPriorities).map(([value, label]) => (
                      <option key={value} value={value}>
                        {i18nLabel(label)}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="wu-field-label">
                  {i18nText('Due date')}{' '}
                  <Input
                    name="dueDate"
                    type="date"
                    min={today}
                    max="9999-12-31"
                    readOnly={taskSaving}
                  />
                </label>
              </div>
              {taskError && <p>{i18nError(taskError)}</p>}
              <div className="wu-modal-actions">
                <Button
                  variant="secondary"
                  type="button"
                  disabled={taskSaving}
                  onClick={() => setModal(null)}
                >
                  {i18nText('Cancel')}{' '}
                </Button>
                <Button variant="primary" type="submit" disabled={taskSaving}>
                  <Plus size={15} />
                  {taskSaving ? i18nText('Creating…') : i18nText('Create task')}
                </Button>
              </div>
            </form>
          ) : (
            <form onSubmit={submitInvite}>
              <label className="wu-field-label">
                {i18nText('Username or email address')}{' '}
                <Input
                  autoFocus
                  name="identifier"
                  type="text"
                  placeholder={i18nText('Enter username or email')}
                  required
                  readOnly={taskSaving}
                  aria-describedby="invite-email-help"
                />
              </label>
              <p id="invite-email-help" className="wu-muted">
                {i18nText(
                  "Enter the email of an existing DevUP user. They'll receive an in-app invitation and can accept or decline.",
                )}{' '}
              </p>
              {taskError && <p>{i18nError(taskError)}</p>}
              <div className="wu-modal-actions">
                <Button
                  variant="secondary"
                  type="button"
                  disabled={taskSaving}
                  onClick={() => setModal(null)}
                >
                  {i18nText('Cancel')}{' '}
                </Button>
                <Button variant="primary" type="submit" disabled={taskSaving}>
                  <Plus size={15} />
                  {taskSaving ? i18nText('Sending…') : i18nText('Invite member')}
                </Button>
              </div>
            </form>
          )}
        </Drawer>
      )}
      {chat.notices[0] && (
        <MessageToast
          key={chat.notices[0].threadId}
          notice={chat.notices[0]}
          members={members.items ?? []}
          workspaceName={workspaceName}
          onOpen={() => {
            const notice = chat.notices[0];

            chat.dismissNotice(notice.message.id);
            navigate('chat', notice.threadId === 'team' ? '' : 'dm-' + notice.threadId);
          }}
          onDismiss={() => chat.dismissNotice(chat.notices[0].message.id)}
        />
      )}
      <ToastViewport />
    </div>
  );
}
