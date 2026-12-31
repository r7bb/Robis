import { meetings } from '@robis/database';
import { occurrences, type Repeating } from '@robis/shared';
import { sql } from 'drizzle-orm';

/**
 * Where a meeting stands in time (B8): its last start, kept on the row so
 * the lists can filter on it, and the next occurrence to show. Both from
 * the shared occurrence rules, so the lists, the feed and the week view
 * agree on every repeat.
 */

/** How long a finished meeting keeps showing in the upcoming list. */
export const GRACE_MINUTES = 30;

/** When the last occurrence starts. */
export function lastStartOf(meeting: Repeating): Date {
  return occurrences(meeting).at(-1)!;
}

/** The first occurrence starting at or after `cutoff`, or the last one. */
function nextStartOf(meeting: Repeating, cutoff: Date): Date {
  const all = occurrences(meeting);
  return all.find((start) => start.getTime() >= cutoff.getTime()) ?? all.at(-1)!;
}

/** A row with its next occurrence beside it. */
export function withNext<T extends Repeating>(row: T, cutoff: Date): T & { nextStartsAt: Date } {
  return { ...row, nextStartsAt: nextStartOf(row, cutoff) };
}

/**
 * A meeting's next start as SQL, to within the hour a clock change moves
 * it (B8): a one-off's start, or a repeat's first start plus whole weeks
 * up to `cutoff`. Orders the upcoming page so it holds the soonest fifty;
 * the exact order is set from the shared occurrence rules after.
 */
export function nextStartSql(cutoff: Date) {
  const at = sql`${cutoff.toISOString()}::timestamptz`;
  return sql`case when ${meetings.repeatCount} is null or ${meetings.startsAt} >= ${at}
    then ${meetings.startsAt}
    else ${meetings.startsAt} + ceil(extract(epoch from (${at} - ${meetings.startsAt})) / 604800) * interval '7 days'
  end`;
}
