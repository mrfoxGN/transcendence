import { i18nText } from '../../../shared/i18n/ui';
import { useLanguage } from '../../../shared/i18n/LanguageProvider';
import { ArrowRight } from 'lucide-react';
import { Panel, Pill } from '../components';
import type { Task } from '../types';
import { AvatarGroup } from '../WorkspaceControls';

export function WorkspaceProgress({
  tasks,
  columns,
  onOpenBoard,
  compact = false,
}: {
  tasks: Task[];
  columns: string[];
  onOpenBoard: () => void;
  compact?: boolean;
}) {
  useLanguage();

  const counts = columns.map((status) => ({
    status,
    count: tasks.filter((task) => task.status === status).length,
  }));
  const total = counts.reduce((sum, entry) => sum + entry.count, 0);
  const done = counts.find((entry) => entry.status === 'Done')?.count ?? 0;
  const blocked = tasks.filter((task) => task.isBlocked && task.status !== 'Done').length;
  const percentage = total ? Math.floor((done / total) * 100) : 0;
  const contributors = [
    ...new Map(
      tasks
        .filter((task) => task.initials && task.person)
        .map((task) => [task.person, { name: task.person, initials: task.initials }]),
    ).values(),
  ];

  return (
    <Panel className="wu-home-progress">
      <div className="wu-panel-heading">
        <h2>{i18nText('Workspace progress')}</h2>
        <button className="wu-text-button" type="button" onClick={onOpenBoard}>
          {i18nText('View board')} <ArrowRight size={14} />
        </button>
      </div>
      {total ? (
        <>
          <div className="wu-home-progress-summary">
            <strong>{percentage}%</strong>
            <span>
              {done} {i18nText('of')} {total} {i18nText('tasks done')}{' '}
            </span>
          </div>
          <progress
            className="wu-home-progress-bar"
            value={done}
            max={total}
            aria-label={i18nText('Tasks completed')}
            aria-valuetext={`${done} of ${total} tasks done`}
          />
          {!compact && (
            <dl className="wu-home-progress-breakdown">
              {counts
                .filter((entry) => entry.status !== 'Done')
                .map(({ status, count }) => (
                  <div key={status}>
                    <dt>{status === 'Review' ? i18nText('In review') : status}</dt>
                    <dd>{count}</dd>
                  </div>
                ))}
            </dl>
          )}
          {blocked > 0 && (
            <Pill tone="red">
              {blocked} {i18nText('blocked')}
            </Pill>
          )}
          {!compact && contributors.length > 0 && (
            <div className="wu-progress-contributors">
              <span>{i18nText('Contributors')}</span>
              <AvatarGroup people={contributors} />
            </div>
          )}
        </>
      ) : (
        <p className="wu-muted">{i18nText('Add a task to start tracking progress.')}</p>
      )}
    </Panel>
  );
}
