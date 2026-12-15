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
  const span = Math.max(0, now.getTime() - new Date(since).getTime());
  if (span < HOUR) return 'less than an hour';
  if (span < DAY) return counted(Math.floor(span / HOUR), 'hour');
  if (span < 2 * WEEK) return counted(Math.floor(span / DAY), 'day');
  if (span < WEEKS_BEFORE_MONTHS * WEEK) return counted(Math.floor(span / WEEK), 'week');
  return counted(Math.floor(span / MONTH), 'month');
}
