import { Button } from '../../shared/ui';
import { i18nLabel, i18nText } from '../../shared/i18n/ui';
import { useLanguage } from '../../shared/i18n/LanguageProvider';
import { SlidersHorizontal, X } from 'lucide-react';
import { useId, useRef } from 'react';
import { Select } from '../../shared/controls/Select';
import type { Task } from './types';
import { isDueInNextSevenDays, isOverdue, nextSevenDaysLabel } from './workspace-calendar';

export type Facets = { assignee: string; priority: string; due: string };

export const emptyFacets: Facets = { assignee: '', priority: '', due: '' };

export function matchesTaskFacets(task: Task, value: Facets, today: string, end: string) {
  return (
    (!value.assignee ||
      (value.assignee === 'unassigned' ? !task.assigneeId : task.assigneeId === value.assignee)) &&
    (!value.priority || task.priority === value.priority) &&
    (value.due === '' ||
      (value.due === 'Overdue'
        ? isOverdue(task, today)
        : value.due === nextSevenDaysLabel
          ? isDueInNextSevenDays(task, today, end)
          : !task.dueDate))
  );
}

export function TaskFacets({
  tasks,
  value,
  onChange,
}: {
  tasks: Task[];
  value: Facets;
  onChange: (value: Facets) => void;
}) {
  useLanguage();

  const id = useId();
  const popover = useRef<HTMLDivElement>(null);
  const people = [
    ...new Map(
      tasks.flatMap((task) => (task.assigneeId ? [[task.assigneeId, task.person] as const] : [])),
    ).entries(),
  ];

  const asOptions = (labels: string[]) => labels.map((label) => ({ value: label, label }));

  const facets = [
    {
      key: 'assignee',
      get label() {
        return i18nText('Assignee');
      },
      options: [
        {
          value: 'unassigned',
          get label() {
            return i18nText('Unassigned');
          },
        },
        ...people.map(([id, name]) => ({
          value: id,
          label: people.some(([otherId, otherName]) => id !== otherId && name === otherName)
            ? name + ' (' + id.slice(-8) + ')'
            : name,
        })),
      ],
    },
    {
      key: 'priority',
      get label() {
        return i18nText('Priority');
      },
      options: asOptions([...new Set(tasks.map((task) => task.priority).filter(Boolean))].sort()),
    },
    {
      key: 'due',
      get label() {
        return i18nText('Due date');
      },
      options: asOptions([nextSevenDaysLabel, 'Overdue', 'No due date']),
    },
  ] as const;
  const applied = facets.filter(({ key }) => value[key]);

  return (
    <>
      <Button
        variant="secondary"
        className="wu-button--with-icon"
        type="button"
        popoverTarget={id}
        onClick={(event) => {
          const anchor = event.currentTarget.getBoundingClientRect();

          if (!popover.current) return;

          popover.current.style.left =
            Math.max(8, Math.min(anchor.left, window.innerWidth - 288)) + 'px';
          popover.current.style.top =
            Math.min(anchor.bottom + 6, Math.max(8, window.innerHeight - 288)) + 'px';
        }}
      >
        <SlidersHorizontal size={16} aria-hidden="true" />
        {i18nText('Filter')}
        {applied.length > 0 && ' (' + applied.length + ')'}
      </Button>
      {applied.map(({ key, label, options }) => {
        const selected = options.find((option) => option.value === value[key])?.label ?? label;

        return (
          <button
            key={key}
            type="button"
            className="wu-task-filter-tag"
            aria-label={i18nText('Remove {v0} filter: {v1}', {
              v0: i18nLabel(label),
              v1: i18nLabel(selected),
            })}
            onClick={() => onChange({ ...value, [key]: '' })}
          >
            {i18nLabel(selected)} <X size={13} aria-hidden="true" />
          </button>
        );
      })}
      <div
        ref={popover}
        id={id}
        popover="auto"
        className="wu-task-facets wu-task-filter-popover"
        role="group"
        aria-label={i18nText('Filter tasks')}
      >
        {facets.map(({ key, label, options }) => (
          <label key={key}>
            {i18nLabel(label)}
            <Select
              className="wu-select"
              value={value[key]}
              onChange={(event) => onChange({ ...value, [key]: event.target.value })}
            >
              <option value="">{i18nText('Any')}</option>
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {i18nLabel(option.label)}
                </option>
              ))}
            </Select>
          </label>
        ))}
        {Object.values(value).some(Boolean) && (
          <Button type="button" variant="secondary" onClick={() => onChange(emptyFacets)}>
            {i18nText('Clear filters')}{' '}
          </Button>
        )}
      </div>
    </>
  );
}
