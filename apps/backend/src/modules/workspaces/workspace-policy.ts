import { BadRequestException, ConflictException } from '@nestjs/common';

export const defaultWorkspaceTimeZone = 'Africa/Casablanca';

export function assertWorkspaceWritable(
  workspace: { archivedAt?: Date | null } | undefined,
) {
  if (workspace?.archivedAt)
    throw new ConflictException(
      'This workspace is archived. Restore it before making changes.',
    );
}

export function workspaceCalendarDate(
  instant: Date,
  timeZone = defaultWorkspaceTimeZone,
): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function assertDateNotBeforeToday(
  date: string | null | undefined,
  label: string,
  timeZone = defaultWorkspaceTimeZone,
  existingDate?: string | null,
): void {
  if (!date || date === existingDate) return;
  if (date < workspaceCalendarDate(new Date(), timeZone)) {
    throw new BadRequestException(`${label} cannot be in the past.`);
  }
}

export function validateWorkspaceTimeZone(value: string) {
  if (
    typeof value !== 'string' ||
    !/^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+)$/.test(value)
  ) {
    throw new BadRequestException('Choose a valid IANA time zone.');
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return value;
  } catch {
    throw new BadRequestException('Choose a valid IANA time zone.');
  }
}
