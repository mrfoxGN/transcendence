import { TaskStatus } from '../../database/enums/database.enums';

export type AnalyticsTask = {
  id: string;
  taskNumber: number;
  title: string;
  status: TaskStatus;
  createdAt: Date;
  deletedAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
};

export type AnalyticsTransition = {
  taskId: string;
  fromStatus: TaskStatus | null;
  toStatus: TaskStatus;
  changedAt: Date;
};

type ReportTask = {
  id: string;
  taskKey: string;
  title: string;
  deleted: boolean;
};

type StatusPoint = { at: number; status: TaskStatus };
type DailyPoint = { day: string; at: number };
type DailyRow = {
  day: string;
  completed: number;
  counts: Record<TaskStatus, number>;
};
type Completion = ReportTask & { day: string; at: string };
type Duration = ReportTask & { progressMs: number; reviewMs: number };
type FlowTask = ReportTask & { status: TaskStatus };

const DAY_MS = 24 * 60 * 60 * 1000;
const statuses = Object.values(TaskStatus);

export function reportingCalendar(timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  function dayOf(time: number): string {
    const parts = formatter.formatToParts(time);
    return ['year', 'month', 'day']
      .map((type) => parts.find((part) => part.type === type)!.value)
      .join('-');
  }

  function offsetDay(day: string, offset: number): string {
    // Shift the calendar date in UTC so short or long local days do not affect it.
    const midnight = Date.parse(day + 'T00:00:00Z');
    return new Date(midnight + offset * DAY_MS).toISOString().slice(0, 10);
  }

  function startOf(day: string): number {
    const utcMidnight = Date.parse(day + 'T00:00:00Z');
    let lower = utcMidnight - 2 * DAY_MS;
    let upper = utcMidnight + 2 * DAY_MS;

    // Find the first instant of the local date, even when clocks skip midnight.
    while (lower < upper) {
      const middle = Math.floor((lower + upper) / 2);
      if (dayOf(middle) < day) {
        lower = middle + 1;
      } else {
        upper = middle;
      }
    }

    return lower;
  }

  return { dayOf, offsetDay, startOf };
}

export function analyticsWindow(now: Date, days: number, timeZone: string) {
  const calendar = reportingCalendar(timeZone);
  const end = now.getTime();
  const today = calendar.dayOf(end);
  const firstDay = calendar.offsetDay(today, 1 - days);
  const points: DailyPoint[] = [];

  for (let index = 0; index < days; index++) {
    const day = calendar.offsetDay(firstDay, index);
    // Earlier days use their last instant. Today stops at the report timestamp.
    const at =
      day === today ? end : calendar.startOf(calendar.offsetDay(day, 1)) - 1;
    points.push({ day, at });
  }

  return {
    calendar,
    start: calendar.startOf(firstDay),
    end,
    today,
    points,
    timeZone,
  };
}

type AnalyticsWindow = ReturnType<typeof analyticsWindow>;

function buildTaskTimeline(
  task: AnalyticsTask,
  transitions: AnalyticsTransition[],
): StatusPoint[] {
  const createdAt = task.createdAt.getTime();
  const firstTransition = transitions[0];

  if (firstTransition) {
    const timeline: StatusPoint[] = [
      {
        at: createdAt,
        status: firstTransition.fromStatus ?? TaskStatus.BACKLOG,
      },
    ];

    // The query supplies transitions in chronological order.
    for (const transition of transitions) {
      timeline.push({
        at: transition.changedAt.getTime(),
        status: transition.toStatus,
      });
    }

    return timeline;
  }

  // Older tasks can have a completion or cancellation timestamp without history.
  let statusChangedAt: Date | null = null;
  if (task.status === TaskStatus.DONE) {
    statusChangedAt = task.completedAt;
  } else if (task.status === TaskStatus.CANCELLED) {
    statusChangedAt = task.cancelledAt;
  }

  if (statusChangedAt && statusChangedAt.getTime() >= createdAt) {
    return [
      { at: createdAt, status: TaskStatus.BACKLOG },
      { at: statusChangedAt.getTime(), status: task.status },
    ];
  }

  return [{ at: createdAt, status: task.status }];
}

export function buildAnalytics(
  tasks: AnalyticsTask[],
  history: AnalyticsTransition[],
  window: AnalyticsWindow,
  flowDay: string,
) {
  const rows: DailyRow[] = window.points.map(({ day }) => ({
    day,
    completed: 0,
    counts: Object.fromEntries(statuses.map((status) => [status, 0])) as Record<
      TaskStatus,
      number
    >,
  }));
  const rowsByDay = new Map(rows.map((row) => [row.day, row]));
  const historyByTask = new Map<string, AnalyticsTransition[]>();

  for (const transition of history) {
    const transitions = historyByTask.get(transition.taskId) ?? [];
    transitions.push(transition);
    historyByTask.set(transition.taskId, transitions);
  }

  const completions: Completion[] = [];
  const durations: Duration[] = [];
  const flowTasks: FlowTask[] = [];

  for (const task of tasks) {
    const deletedAt = task.deletedAt?.getTime() ?? Infinity;
    const summary: ReportTask = {
      id: task.id,
      taskKey: 'TASK-' + task.taskNumber,
      title: task.title,
      deleted: task.deletedAt !== null,
    };
    const timeline = buildTaskTimeline(task, historyByTask.get(task.id) ?? []);

    let progressMs = 0;
    let reviewMs = 0;

    for (const [index, entry] of timeline.entries()) {
      const nextChange = timeline[index + 1]?.at ?? Infinity;
      const intervalStart = Math.max(entry.at, window.start);
      const intervalEnd = Math.min(nextChange, deletedAt, window.end);
      const elapsed = Math.max(0, intervalEnd - intervalStart);

      if (entry.status === TaskStatus.IN_PROGRESS) {
        progressMs += elapsed;
      } else if (entry.status === TaskStatus.REVIEW) {
        reviewMs += elapsed;
      }

      // The first entry is the starting status. Only a later move into Done counts.
      const enteredDone =
        index > 0 &&
        entry.status === TaskStatus.DONE &&
        timeline[index - 1].status !== TaskStatus.DONE;
      const inReport =
        entry.at >= window.start &&
        entry.at <= window.end &&
        entry.at < deletedAt;

      if (enteredDone && inReport) {
        const day = window.calendar.dayOf(entry.at);
        const row = rowsByDay.get(day);
        if (row) {
          row.completed++;
          completions.push({
            ...summary,
            day,
            at: new Date(entry.at).toISOString(),
          });
        }
      }
    }

    if (progressMs > 0 || reviewMs > 0) {
      durations.push({ ...summary, progressMs, reviewMs });
    }

    // Advance through the same timeline as daily snapshots move forward.
    let statusIndex = 0;
    for (const [rowIndex, point] of window.points.entries()) {
      if (point.at < timeline[0].at || point.at >= deletedAt) {
        continue;
      }

      while (
        statusIndex + 1 < timeline.length &&
        timeline[statusIndex + 1].at <= point.at
      ) {
        statusIndex++;
      }

      const status = timeline[statusIndex].status;
      rows[rowIndex].counts[status]++;
      if (point.day === flowDay) {
        flowTasks.push({ ...summary, status });
      }
    }
  }

  completions.sort((left, right) => right.at.localeCompare(left.at));

  return {
    timeZone: window.timeZone,
    asOf: new Date(window.end).toISOString(),
    flowDay,
    rows,
    completions,
    durations,
    flowTasks,
  };
}
