import { daysSince, type IssueStatus, isStuck } from '@robis/shared';

/**
 * How long an issue has sat in its status, as a span ("3 days"), for a
 * line like "In progress for 3 days". Rounded down, so "1 day" means a
 * full day has passed. A clock a little ahead never makes it negative.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const MONTH = 30 * DAY;
const WEEKS_BEFORE_MONTHS = 8;

function counted(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

export function timeInStatus(since: string | Date, now: Date = new Date()): string {
  return spanInWords(now.getTime() - new Date(since).getTime());
}

/** A span in milliseconds as words, by the same steps: "less than an hour", "3 days". */
export function spanInWords(ms: number): string {
  const span = Math.max(0, ms);
  if (span < HOUR) return 'less than an hour';
  if (span < DAY) return counted(Math.floor(span / HOUR), 'hour');
  if (span < 2 * WEEK) return counted(Math.floor(span / DAY), 'day');
  if (span < WEEKS_BEFORE_MONTHS * WEEK) return counted(Math.floor(span / WEEK), 'week');
  return counted(Math.floor(span / MONTH), 'month');
}

/** The mark on a card stuck a while: short on the card, whole when read aloud. */
export type StuckMark = { text: string; title: string };

/** How each column where work can stall reads in a sentence. */
const IN_A_SENTENCE: Readonly<Record<string, string>> = {
  IN_PROGRESS: 'In progress',
  IN_REVIEW: 'In review',
};

/**
 * The quiet mark on a card that has sat a week or more in progress or in
 * review: "9d here" on the card, "In progress for 9 days" to read aloud.
 * Nothing for any other column, inside a week, or for a card the server
 * has not yet dated (one made offline). The rule is the shared `isStuck`,
 * the same the board's Stuck filter uses.
 */
export function stuckMark(
  status: IssueStatus,
  since: string | Date | null | undefined,
  now: Date = new Date(),
): StuckMark | null {
  if (!since || !isStuck({ status, statusSince: since }, now)) return null;
  return {
    text: `${daysSince(since, now)}d here`,
    title: `${IN_A_SENTENCE[status]} for ${timeInStatus(since, now)}`,
  };
}
