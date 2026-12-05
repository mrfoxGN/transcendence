import { formatTaskDue } from './workspace-calendar';
import { i18nLabel, i18nText } from '../../shared/i18n/ui';
import { Avatar, Badge as Pill } from '../../shared/ui';
import { useLanguage } from '../../shared/i18n/LanguageProvider';

// Compatibility exports keep existing page imports stable during migration.
export {
  Avatar,
  EmptyState,
  FilterChips,
  IconTile,
  Card as Panel,
  Badge as Pill,
} from '../../shared/ui';
import type { Task } from './types';

export function TaskPriority({ priority }: { priority: Task['priority'] }) {
  useLanguage();

  return (
    <span className={`wu-priority wu-priority--${priority.toLowerCase()}`}>
      <i aria-hidden="true" />
      {i18nLabel(priority)}
    </span>
  );
}

export function TaskTable({ items, onSelect }: { items: Task[]; onSelect: (task: Task) => void }) {
  useLanguage();

  return (
    <table className="wu-table wu-list-table" role="table" aria-label={i18nText('Backlog tasks')}>
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col">{i18nText('Task')}</th>
          <th scope="col">{i18nText('Status')}</th>
          <th scope="col">{i18nText('Priority')}</th>
          <th scope="col">{i18nText('Assignee')}</th>
          <th scope="col">{i18nText('Due date')}</th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {items.map((task) => (
          <tr role="row" className="wu-task-list-row" key={task.id} onClick={() => onSelect(task)}>
            <td role="cell">
              <button
                className="wu-list-item-name"
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onSelect(task);
                }}
              >
                {task.title}
              </button>
            </td>
            <td role="cell" data-label="Status" data-label-text={i18nLabel('Status')}>
              <Pill
                status={task.status}
                tone={
                  task.status === 'Done'
                    ? 'mint'
                    : task.status === 'Review'
                      ? 'pink'
                      : task.status === 'In progress'
                        ? 'violet'
                        : task.status === 'Ready'
                          ? 'blue'
                          : 'neutral'
                }
              >
                {i18nLabel(task.status)}
              </Pill>
            </td>
            <td role="cell" data-label="Priority" data-label-text={i18nLabel('Priority')}>
              <TaskPriority priority={task.priority} />
            </td>
            <td role="cell" data-label="Assignee" data-label-text={i18nLabel('Assignee')}>
              <span className="wu-person">
                {task.assigneeId && (
                  <Avatar
                    src={task.assigneeAvatarUrl}
                    initials={task.initials}
                    preview={false}
                    small
                  />
                )}
                {task.person}
              </span>
            </td>
            <td
              role="cell"
              data-label="Due date"
              data-label-text={i18nLabel('Due date')}
              className="wu-muted"
            >
              {formatTaskDue(task)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ActivityList({
  items = [],
  compact = false,
}: {
  items?: { name: string; action: string; time: string; initials: string; color: string }[];
  compact?: boolean;
}) {
  useLanguage();

  return (
    <div className={`wu-activity-list${compact ? ' wu-activity-list--compact' : ''}`}>
      {items.map((item, index) => (
        <div className="wu-activity-item" key={`${item.name}-${item.action}-${index}`}>
          <Avatar initials={item.initials} tone={item.color} small />
          <div>
            <strong>{item.name}</strong>
            <p>{item.action}</p>
          </div>
          <time>{item.time}</time>
        </div>
      ))}
    </div>
  );
}
