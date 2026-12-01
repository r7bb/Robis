/**
 * The board's due-day filter, read on the asker's own calendar day: the same
 * days on the device and on the server, so a filtered board and the list
 * it pages through agree.
 */

export const DUE_FILTERS = ['overdue', 'today', 'week', 'none'] as const;
export type DueFilter = (typeof DUE_FILTERS)[number];

/** The days through "this week": today and the six after it. */
const WEEK_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The day `days` after `day`, both `YYYY-MM-DD`. */
export function daysAfter(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The last day "this week" reaches from `today`. */
export const weekEnd = (today: string) => daysAfter(today, WEEK_DAYS - 1);

/**
 * Whether an issue passes the due filter on `today`. Overdue is a day gone
 * by on work still open; this week is today and the six days after it.
 */
export function matchesDue(
  issue: { dueOn: string | null; status: string },
  due: DueFilter,
  today: string,
): boolean {
  const { dueOn } = issue;
  if (due === 'none') return dueOn === null;
  if (dueOn === null) return false;
  if (due === 'overdue')
    return dueOn < today && issue.status !== 'DONE' && issue.status !== 'CANCELED';
  if (due === 'today') return dueOn === today;
  return dueOn >= today && dueOn <= weekEnd(today);
}
