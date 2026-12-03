import { fromZonedTime } from 'date-fns-tz';
import {
  defaultWorkspaceTimeZone,
  workspaceCalendarDate,
} from '../workspaces/workspace-policy';

export function legacyDeadlineDate(value: string | Date, timeZone = defaultWorkspaceTimeZone): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return workspaceCalendarDate(new Date(value), timeZone);
}

export function taskDeadline(
  dueDate: string | null | undefined,
  dueAt: string | null | undefined,
  timeZone = defaultWorkspaceTimeZone,
): Date | null {
  // Prioritize dueAt when it contains a value
  if (dueAt != null) {
    return new Date(dueAt);
  }

  // Otherwise, use dueDate
  if (dueDate != null) {
    return fromZonedTime(
      `${dueDate}T23:59:59.999`,
      timeZone,
    );
  }
  return null;
}