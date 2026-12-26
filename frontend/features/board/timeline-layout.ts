import { ISSUE_STATUSES, type IssueStatus, type TIMELINE_GROUPS } from '@robis/shared';
import { addDays, daysBetween } from '../../lib/due-date.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';

/**
 * The timeline view's layout: the weeks it spans, where each issue's due
 * day falls on them, which row (lane) it takes so none overlap, and the
 * cycles as bands behind. Days are `YYYY-MM-DD` calendar days, so there is
 * no time of day or zone to get wrong; positions are in days from the
 * first day shown, for the view to multiply by its own day width.
 */

export type TimelineGroup = (typeof TIMELINE_GROUPS)[number];

/** Each grouping by the name the table's columns give it, in the chosen language. */
export const GROUP_NAMES: Record<TimelineGroup, MessageKey> = {
  assignee: 'table.col.assignee',
  status: 'table.col.status',
};

/** How wide a day is drawn, in pixels; a week is seven of them. */
export const DAY_PX = 16;
/** How wide an issue is drawn, in days: the stretch of its lane it takes. */
export const ISSUE_DAYS = 11;

const WEEK = 7;
/** How far back the axis reaches at most, so years-old due days do not stretch it. */
const MOST_WEEKS_BACK = 26;
/** How far ahead it reaches at most. */
const MOST_WEEKS_AHEAD = 52;
/** Always this much before today, so today is never at the very edge. */
const WEEKS_BEFORE_TODAY = 1;
/** And this much after it, room for the last issue's name to be read. */
const WEEKS_AFTER_TODAY = 4;
const WEEKS_AFTER_LAST = 2;

type Params = { get(key: string): string | null };

/** The grouping the address asks for (`group=`), or by assignee. */
export function groupFromParams(params: Params): TimelineGroup {
  const asked = params.get('group');
  return asked === 'status' ? 'status' : 'assignee';
}

/** The Monday of the week `day` falls in. */
export function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + WEEK - 1) % WEEK));
}

export type Span = { start: string; days: number };

const earlier = (a: string, b: string) => (a < b ? a : b);
const later = (a: string, b: string) => (a > b ? a : b);

/**
 * The days the axis covers, whole weeks from a Monday: from the earliest due
 * day or cycle start to the latest due day or cycle end, today always
 * inside with a little room either side, and never more than half a year
 * back or a year ahead.
 */
export function timelineSpan(
  today: string,
  dueDays: readonly string[],
  cycles: readonly { startsOn: string; endsOn: string }[],
): Span {
  const starts = [...dueDays, ...cycles.map((c) => c.startsOn)];
  const ends = [...dueDays, ...cycles.map((c) => c.endsOn)];
  const first = starts.reduce(earlier, addDays(today, -WEEKS_BEFORE_TODAY * WEEK));
  const last = ends.reduce(later, addDays(today, WEEKS_AFTER_TODAY * WEEK));
  const from = mondayOf(later(first, addDays(today, -MOST_WEEKS_BACK * WEEK)));
  const to = earlier(
    addDays(last, WEEKS_AFTER_LAST * WEEK),
    addDays(today, MOST_WEEKS_AHEAD * WEEK),
  );
  const weeks = Math.ceil((daysBetween(from, to) + 1) / WEEK);
  return { start: from, days: weeks * WEEK };
}

/** The first day of each week on the axis. */
export function weekStarts(span: Span): string[] {
  return Array.from({ length: span.days / WEEK }, (_, week) => addDays(span.start, week * WEEK));
}

/** Where `day` falls, in days from the first shown; outside the span it is below 0 or past the end. */
export function dayOffset(span: Span, day: string): number {
  return daysBetween(span.start, day);
}

export type TimelineIssue = {
  id: string;
  status: IssueStatus;
  assigneeId: string | null;
  assigneeName: string | null;
  dueOn?: string | null;
};

export type Placed<T> = {
  issue: T;
  /** Its due day, in days from the first shown, held inside the span. */
  day: number;
  /** The row within its group it is drawn on. */
  lane: number;
  /** Due before or after the span, so drawn at its edge. */
  outside: 'before' | 'after' | null;
};

export type TimelineRow<T> = {
  id: string;
  /** Grouped by assignee, their name (`id` is `NO_ONE` for those given to no one); else null. */
  name: string | null;
  status: IssueStatus | null;
  placed: Placed<T>[];
  lanes: number;
};

/** For the rows of issues given to no one, by assignee. */
export const NO_ONE = 'none';

function groupKey(issue: TimelineIssue, by: TimelineGroup): string {
  return by === 'status' ? issue.status : (issue.assigneeId ?? NO_ONE);
}

/**
 * Each issue on the first lane free at its day, a lane taken for `width`
 * days from there (as wide as its name is drawn). The issues come in day
 * order, so a lane is free once its last issue's width has passed.
 */
function packLanes<T>(placed: Omit<Placed<T>, 'lane'>[], width: number): Placed<T>[] {
  const freeFrom: number[] = [];
  return placed.map((item) => {
    let lane = freeFrom.findIndex((free) => free <= item.day);
    if (lane < 0) lane = freeFrom.length;
    freeFrom[lane] = item.day + width;
    return { ...item, lane };
  });
}

function place<T extends TimelineIssue>(issue: T, span: Span): Omit<Placed<T>, 'lane'> {
  const offset = dayOffset(span, issue.dueOn as string);
  const outside = offset < 0 ? 'before' : offset >= span.days ? 'after' : null;
  return { issue, day: Math.min(Math.max(offset, 0), span.days - 1), outside };
}

/** Status rows in the board's order; assignee rows by name, those given to no one last. */
function compareRows(by: TimelineGroup) {
  return (a: TimelineRow<unknown>, b: TimelineRow<unknown>) => {
    if (by === 'status') {
      return (
        ISSUE_STATUSES.indexOf(a.status as IssueStatus) -
        ISSUE_STATUSES.indexOf(b.status as IssueStatus)
      );
    }
    const nobody = (row: TimelineRow<unknown>) => (row.id === NO_ONE ? 1 : 0);
    return nobody(a) - nobody(b) || (a.name ?? '').localeCompare(b.name ?? '');
  };
}

/**
 * The issues with a due day, in rows by assignee or status, each placed on
 * the span and packed into lanes `width` days wide; and those with none,
 * in the order given, for a list of their own.
 */
export function layOutTimeline<T extends TimelineIssue>(
  issues: readonly T[],
  by: TimelineGroup,
  span: Span,
  width: number,
): { rows: TimelineRow<T>[]; undated: T[] } {
  const dated = issues.filter((issue) => issue.dueOn);
  const undated = issues.filter((issue) => !issue.dueOn);
  // Stable: issues due the same day keep the order given.
  const byDay = [...dated].sort((a, b) => (a.dueOn as string).localeCompare(b.dueOn as string));
  const groups = new Map<string, T[]>();
  for (const issue of byDay) {
    const key = groupKey(issue, by);
    groups.set(key, [...(groups.get(key) ?? []), issue]);
  }
  const rows = [...groups.entries()].map(([id, members]): TimelineRow<T> => {
    const placed = packLanes(
      members.map((issue) => place(issue, span)),
      width,
    );
    const first = members[0] as T;
    return {
      id,
      name: by === 'assignee' ? first.assigneeName : null,
      status: by === 'status' ? first.status : null,
      placed,
      lanes: Math.max(1, ...placed.map((item) => item.lane + 1)),
    };
  });
  return { rows: rows.sort(compareRows(by)), undated };
}

export type Band = { id: string; name: string; from: number; length: number };

/** The cycles as bands on the span: where each starts and how many days it runs, cut to the span. */
export function cycleBands(
  cycles: readonly { id: string; name: string; startsOn: string; endsOn: string }[],
  span: Span,
): Band[] {
  return cycles.flatMap((cycle) => {
    const from = Math.max(dayOffset(span, cycle.startsOn), 0);
    const to = Math.min(dayOffset(span, cycle.endsOn), span.days - 1);
    return to < from ? [] : [{ id: cycle.id, name: cycle.name, from, length: to - from + 1 }];
  });
}

/** The span with whole weeks added at its end, so it is at least `days` long: a wide box is filled. */
export function widenSpan(span: Span, days: number): Span {
  if (span.days >= days) return span;
  return { ...span, days: Math.ceil(days / WEEK) * WEEK };
}
