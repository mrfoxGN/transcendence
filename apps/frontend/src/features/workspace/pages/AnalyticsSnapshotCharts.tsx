import { useMediaQuery } from '../../../shared/useMediaQuery';
import { Select } from '../../../shared/controls/Select';
import { i18nLabel, i18nText } from '../../../shared/i18n/ui';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { useState, type CSSProperties } from 'react';
import { ChartTooltipSurface } from '../../../shared/charts/ChartTooltipSurface';
import { IllustratedEmptyState } from '../../../shared/illustrations/EmptyIllustration';
import { Panel } from '../components';
import type { Task } from '../types';
import { addCalendarDays, isOpenTask } from '../workspace-calendar';
import type { Project } from '../workspace-projects';
import { statusLabels, type Member } from '../workspace-tasks';

type Slice = { label: string; color: string; tasks: Task[] };
type Group = { id: string; label: string; tasks: Task[] };
type Open = (title: string, tasks: Task[]) => void;
const stageColors = [
  'var(--chart-todo)',
  'var(--chart-todo)',
  'var(--chart-ready)',
  'var(--chart-progress)',
  'var(--chart-review)',
  'var(--chart-done)',
  'var(--chart-cancelled)',
];
const stages = Object.values(statusLabels);
const paint = (color: string) => ({ '--snapshot-color': color }) as CSSProperties;
const detail = (slice: Slice, total: number) =>
  `${slice.tasks.length} ${slice.tasks.length === 1 ? 'task' : 'tasks'} · ${total ? Math.round((slice.tasks.length / total) * 100) : 0}%`;

function EmptyChart() {
  useLanguage();
  return (
    <IllustratedEmptyState
      compact
      kind="analytics"
      title={i18nText('No tasks to show')}
      detail={i18nText('Tasks will appear here as your workspace grows.')}
    />
  );
}

function Legend({ slices, onOpen }: { slices: Slice[]; onOpen: Open }) {
  useLanguage();
  const total = slices.reduce((sum, slice) => sum + slice.tasks.length, 0);
  return (
    <ChartTooltipSurface>
      <ul className="wu-snapshot-legend">
        {slices.map((slice) => (
          <li key={slice.label}>
            <button
              type="button"
              style={paint(slice.color)}
              disabled={!slice.tasks.length}
              data-chart-label={i18nLabel(slice.label)}
              data-chart-detail={detail(slice, total)}
              aria-description={detail(slice, total)}
              onClick={() => onOpen(slice.label, slice.tasks)}
            >
              <i aria-hidden="true" />
              <span>{i18nLabel(slice.label)}</span> <strong>{slice.tasks.length}</strong>
            </button>
          </li>
        ))}
      </ul>
    </ChartTooltipSurface>
  );
}

function Donut({
  title,
  description,
  slices,
  value,
  caption,
  onOpen,
}: {
  title: string;
  description: string;
  slices: Slice[];
  value: string;
  caption: string;
  onOpen: Open;
}) {
  useLanguage();
  const total = slices.reduce((sum, slice) => sum + slice.tasks.length, 0);
  let offset = 0;
  return (
    <Panel className="wu-content-panel wu-snapshot-card">
      <div className="wu-snapshot-heading">
        <h3>{i18nLabel(title)}</h3>
        <p>{i18nLabel(description)}</p>
      </div>
      {!total ? (
        <EmptyChart />
      ) : (
        <div className="wu-snapshot-donut-layout">
          <div className="wu-snapshot-donut">
            <svg viewBox="0 0 200 200" aria-hidden="true">
              <circle className="wu-snapshot-track" cx="100" cy="100" r="78" />
              {slices
                .filter((slice) => slice.tasks.length)
                .map((slice) => {
                  const size = (slice.tasks.length / total) * 100;
                  const start = offset;
                  offset += size;
                  return (
                    <circle
                      key={slice.label}
                      cx="100"
                      cy="100"
                      r="78"
                      pathLength="100"
                      fill="none"
                      stroke={slice.color}
                      strokeWidth="18"
                      strokeDasharray={`${Math.max(size - Math.min(1.2, size * 0.15), 0.01)} ${100 - Math.max(size - Math.min(1.2, size * 0.15), 0.01)}`}
                      strokeDashoffset={-start}
                      transform="rotate(-90 100 100)"
                    />
                  );
                })}
            </svg>
            <div className="wu-snapshot-center">
              <strong>{value}</strong>
              <span>{i18nLabel(caption)}</span>
            </div>
          </div>
          <Legend slices={slices} onOpen={onOpen} />
        </div>
      )}
    </Panel>
  );
}

function GroupedBars({
  title,
  description,
  groups,
  onOpen,
}: {
  title: string;
  description: string;
  groups: Group[];
  onOpen: Open;
}) {
  useLanguage();
  const max = Math.max(1, ...groups.map((group) => group.tasks.length));
  return (
    <Panel className="wu-content-panel wu-snapshot-card">
      <div className="wu-snapshot-heading">
        <h3>{i18nLabel(title)}</h3>
        <p>{i18nLabel(description)}</p>
      </div>
      {!groups.length ? (
        <EmptyChart />
      ) : (
        <>
          <ChartTooltipSurface>
            <ul className="wu-snapshot-groups">
              {groups.map((group) => (
                <li key={group.id}>
                  <button
                    className="wu-snapshot-group-label"
                    type="button"
                    onClick={() => onOpen(group.label, group.tasks)}
                    aria-label={i18nText('{v0}: {v1} tasks', {
                      v0: i18nLabel(group.label),
                      v1: group.tasks.length,
                    })}
                  >
                    <span>{i18nLabel(group.label)}</span>
                    <strong>{group.tasks.length}</strong>
                  </button>
                  <div className="wu-snapshot-bar-track">
                    <div
                      className="wu-snapshot-bar"
                      style={{ width: `${(group.tasks.length / max) * 100}%` }}
                    >
                      {stages.map((stage, index) => {
                        const matching = group.tasks.filter((task) => task.status === stage);
                        if (!matching.length) return null;
                        return (
                          <button
                            key={stage}
                            type="button"
                            style={{
                              ...paint(stageColors[index]),
                              width: `${(matching.length / group.tasks.length) * 100}%`,
                            }}
                            data-chart-label={`${i18nLabel(group.label)} · ${i18nLabel(stage)}`}
                            data-chart-detail={i18nText('{v0} tasks', { v0: matching.length })}
                            aria-label={i18nText('{v0}, {v1}: {v2} tasks', {
                              v0: i18nLabel(group.label),
                              v1: i18nLabel(stage),
                              v2: matching.length,
                            })}
                            onClick={() =>
                              onOpen(`${i18nLabel(group.label)} · ${i18nLabel(stage)}`, matching)
                            }
                          />
                        );
                      })}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </ChartTooltipSurface>
          <ul className="wu-snapshot-stage-key">
            {stages
              .filter((stage) =>
                groups.some((group) => group.tasks.some((task) => task.status === stage)),
              )
              .map((stage) => (
                <li key={stage} style={paint(stageColors[stages.indexOf(stage)])}>
                  <i aria-hidden="true" />
                  {i18nLabel(stage)}
                </li>
              ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

export function AnalyticsSnapshotCharts({
  tasks,
  projects,
  members,
  today,
  onOpen,
  projectError,
  retryProjects,
}: {
  tasks: Task[];
  projects?: Project[];
  members: Member[];
  today: string;
  onOpen: Open;
  projectError: boolean;
  retryProjects: () => void;
}) {
  useLanguage();
  const compact = useMediaQuery('(max-width:680px)');
  const [chartSection, setChartSection] = useState('completion');
  const eligible = tasks.filter((task) => task.status !== 'Cancelled');
  const done = eligible.filter((task) => task.status === 'Done');
  const open = tasks.filter(isOpenTask);
  const priorities: Slice[] = ['Urgent', 'High', 'Medium', 'Low'].map((label, index) => ({
    label,
    color: [
      'var(--chart-category-pink)',
      'var(--chart-category-violet)',
      'var(--chart-category-blue)',
      'var(--chart-category-lavender)',
    ][index],
    tasks: open.filter((task) => task.priority === label),
  }));
  const other = open.filter((task) => !['Urgent', 'High', 'Medium', 'Low'].includes(task.priority));
  if (other.length)
    priorities.push({
      get label() {
        return i18nText('Unspecified');
      },
      color: 'var(--chart-todo)',
      tasks: other,
    });
  const end = addCalendarDays(today, 7);
  const due: Slice[] = [
    {
      get label() {
        return i18nText('Overdue');
      },
      color: 'var(--wu-red)',
      tasks: open.filter((task) => task.dueDate && task.dueDate < today),
    },
    {
      get label() {
        return i18nText('Next 7 days');
      },
      color: 'var(--chart-category-violet)',
      tasks: open.filter((task) => task.dueDate && task.dueDate >= today && task.dueDate < end),
    },
    {
      get label() {
        return i18nText('Later');
      },
      color: 'var(--chart-category-blue)',
      tasks: open.filter((task) => task.dueDate && task.dueDate >= end),
    },
    {
      get label() {
        return i18nText('No due date');
      },
      color: 'var(--chart-todo)',
      tasks: open.filter((task) => !task.dueDate),
    },
  ];
  const linked = new Set(
    (projects ?? []).flatMap((project) => project.tasks.map((task) => task.id)),
  );
  const projectGroups = (projects ?? [])
    .map((project) => {
      const ids = new Set(project.tasks.map((task) => task.id));
      return {
        id: project.id,
        label: project.name,
        tasks: tasks.filter((task) => ids.has(task.id)),
      };
    })
    .filter((group) => group.tasks.length);
  const ungrouped = tasks.filter((task) => !linked.has(task.id));
  if (ungrouped.length)
    projectGroups.push({
      id: 'ungrouped',
      get label() {
        return i18nText('No project');
      },
      tasks: ungrouped,
    });
  const assignments = new Map<string, Group>();
  for (const task of open) {
    const id = task.assigneeId || 'unassigned';
    if (!assignments.has(id))
      assignments.set(id, {
        id,
        label: task.assigneeId
          ? (members.find((member) => member.userId === task.assigneeId)?.username ??
            task.person ??
            'Workspace member')
          : 'Unassigned',
        tasks: [],
      });
    assignments.get(id)!.tasks.push(task);
  }
  const order = (a: Group, b: Group) =>
    b.tasks.length - a.tasks.length || a.label.localeCompare(b.label);
  return (
    <>
      {compact && (
        <label className="wu-field-label wu-mobile-chart-selector">
          {i18nText('Chart section')}
          <Select value={chartSection} onChange={(event) => setChartSection(event.target.value)}>
            <option value="completion">{i18nText('Completion and priority')}</option>
            <option value="workload">{i18nText('Due dates and workload')}</option>
            <option value="all">{i18nText('All charts')}</option>
          </Select>
        </label>
      )}
      <div className="wu-analytics-current-charts">
        {(!compact || chartSection !== 'workload') && (
          <>
            <Donut
              title={i18nText('Task completion')}
              description={i18nText('Current tasks · cancelled work excluded')}
              slices={[
                {
                  get label() {
                    return i18nText('Completed');
                  },
                  color: 'var(--chart-category-violet)',
                  tasks: done,
                },
                {
                  get label() {
                    return i18nText('Remaining');
                  },
                  color: 'var(--chart-category-blue)',
                  tasks: eligible.filter(isOpenTask),
                },
              ]}
              value={`${eligible.length ? Math.round((done.length / eligible.length) * 100) : 0}%`}
              caption={i18nText('completed')}
              onOpen={onOpen}
            />
            <Donut
              title={i18nText('Priority breakdown')}
              description={i18nText('Priority of unfinished tasks')}
              slices={priorities}
              value={String(open.length)}
              caption={i18nText('open tasks')}
              onOpen={onOpen}
            />
          </>
        )}
        {(!compact || chartSection !== 'completion') && (
          <>
            <Panel className="wu-content-panel wu-snapshot-card wu-snapshot-wide">
              <div className="wu-snapshot-heading">
                <h3>{i18nText('Due-date health')}</h3>
                <p>{i18nText('Unfinished tasks · dates use the workspace time zone')}</p>
              </div>
              {!open.length ? (
                <EmptyChart />
              ) : (
                <>
                  <ChartTooltipSurface>
                    <div className="wu-snapshot-due-bar">
                      {due
                        .filter((slice) => slice.tasks.length)
                        .map((slice) => (
                          <button
                            key={slice.label}
                            type="button"
                            style={{ ...paint(slice.color), flex: slice.tasks.length }}
                            data-chart-label={i18nLabel(slice.label)}
                            data-chart-detail={detail(slice, open.length)}
                            aria-label={`${i18nLabel(slice.label)}: ${detail(slice, open.length)}`}
                            onClick={() => onOpen(slice.label, slice.tasks)}
                          />
                        ))}
                    </div>
                  </ChartTooltipSurface>
                  <Legend slices={due} onOpen={onOpen} />
                </>
              )}
            </Panel>
            {projectError || !projects ? (
              <Panel className="wu-content-panel wu-snapshot-card">
                <div className="wu-snapshot-heading">
                  <h3>{i18nText('Tasks by project')}</h3>
                </div>
                {projectError ? (
                  <p role="alert">
                    {i18nText('Could not load project assignments.')}{' '}
                    <button type="button" className="wu-text-button" onClick={retryProjects}>
                      {i18nText('Try again')}{' '}
                    </button>
                  </p>
                ) : (
                  <p role="status">{i18nText('Loading project assignments…')}</p>
                )}
              </Panel>
            ) : (
              <GroupedBars
                title={i18nText('Tasks by project')}
                description={i18nText('Current tasks by stage · includes work without a project')}
                groups={projectGroups.sort(order)}
                onOpen={onOpen}
              />
            )}
            <GroupedBars
              title={i18nText('Workload by member')}
              description={i18nText('Open task counts, not effort estimates')}
              groups={[...assignments.values()].sort(order)}
              onOpen={onOpen}
            />
          </>
        )}
      </div>
    </>
  );
}
