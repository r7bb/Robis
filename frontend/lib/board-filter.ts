import {
  type BoardFilter,
  boardFilterSchema,
  type EstimateScale,
  type IssuePriority,
  type IssueStatus,
  isAwaitingApproval,
  isStuck,
  matchesDue,
  matchesEstimate,
  NO_ASSIGNEE,
  NO_CYCLE,
  NO_LABEL,
  NO_MILESTONE,
  NO_RELEASE,
  NO_TYPE,
} from '@robis/shared';
import { localToday } from './due-date.ts';

/**
 * The board's filter (C1) as it lives in the URL, so a filtered board can be
 * shared as a link, survives a reload and works offline: the board already
 * holds every issue on the device, so filtering is done here, not by asking
 * the server again.
 */

/** URL key for each filter field. Short, readable words, not field names. */
const URL_KEYS = {
  status: 'status',
  priority: 'priority',
  assigneeId: 'assignee',
  labelId: 'label',
  cycleId: 'cycle',
  milestoneId: 'milestone',
  customerId: 'customer',
  type: 'type',
  releaseId: 'release',
  carried: 'carried',
  stuck: 'stuck',
  blocked: 'blocked',
  due: 'due',
  estimate: 'estimate',
  awaiting: 'awaiting',
} as const satisfies Record<keyof BoardFilter, string>;

type Field = keyof typeof URL_KEYS;

/** The query keys a board's filter is read from. */
export const BOARD_FILTER_KEYS: readonly string[] = Object.values(URL_KEYS);
const FIELDS = Object.keys(URL_KEYS) as Field[];

/**
 * Read a filter from the query string. A value that is not valid (a status
 * that does not exist, a mangled id) is dropped, not an error: an old link
 * should still open the board.
 */
export function filterFromParams(params: { get(key: string): string | null }): BoardFilter {
  const filter: Record<string, string> = {};
  for (const field of FIELDS) {
    const raw = params.get(URL_KEYS[field]);
    if (raw === null) continue;
    const parsed = boardFilterSchema.shape[field].safeParse(raw);
    if (parsed.success && parsed.data !== undefined) filter[field] = parsed.data;
  }
  return filter as BoardFilter;
}

/** The query string for a filter, in a fixed order; empty for no filter. */
export function filterToQuery(filter: BoardFilter): string {
  const params = new URLSearchParams();
  for (const field of FIELDS) {
    const value = filter[field];
    if (value) params.set(URL_KEYS[field], value);
  }
  return params.toString();
}

/** A copy of the filter with one field set, or cleared when `value` is empty. */
export function withField(filter: BoardFilter, field: Field, value: string): BoardFilter {
  const { [field]: _dropped, ...rest } = filter;
  return value ? ({ ...rest, [field]: value } as BoardFilter) : rest;
}

export function isFiltered(filter: BoardFilter): boolean {
  return FIELDS.some((field) => filter[field] !== undefined);
}

/** Two filters asking for the same issues. */
export function sameFilter(a: BoardFilter, b: BoardFilter): boolean {
  return filterToQuery(a) === filterToQuery(b);
}

type Card = {
  status: IssueStatus;
  dueOn?: string | null;
  priority: IssuePriority;
  assigneeId: string | null;
  labelIds?: readonly string[];
  cycleId?: string | null;
  milestoneId?: string | null;
  /** Its type, or none. */
  typeId?: string | null;
  /** The customers who asked for it; absent for a card made offline. */
  customerIds?: readonly string[];
  releaseId?: string | null;
  carriedOver?: number;
  statusSince?: string | Date | null;
  estimateMinutes?: number | null;
  estimatePoints?: number | null;
  loggedMinutes?: number;
  /** How its board estimates, which the estimate filter reads by; time when not said. */
  estimateScale?: EstimateScale;
  /** Held up by another issue not yet done or canceled; the board learns this apart. */
  blocked?: boolean;
  /** When it was moved to Done on a board that asks for approval; absent for a card made offline. */
  approvalAskedAt?: string | Date | null;
};

/** Each field's test of a card, for a filter that sets it, on the asker's day. */
const TESTS: {
  [F in Field]: (card: Card, value: NonNullable<BoardFilter[F]>, today: string) => boolean;
} = {
  status: (card, value) => card.status === value,
  priority: (card, value) => card.priority === value,
  assigneeId: (card, value) =>
    value === NO_ASSIGNEE ? !card.assigneeId : card.assigneeId === value,
  labelId: (card, value) =>
    value === NO_LABEL ? (card.labelIds ?? []).length === 0 : (card.labelIds ?? []).includes(value),
  cycleId: (card, value) => (value === NO_CYCLE ? !card.cycleId : card.cycleId === value),
  milestoneId: (card, value) =>
    value === NO_MILESTONE ? !card.milestoneId : card.milestoneId === value,
  customerId: (card, value) => (card.customerIds ?? []).includes(value),
  type: (card, value) => (value === NO_TYPE ? !card.typeId : card.typeId === value),
  releaseId: (card, value) => (value === NO_RELEASE ? !card.releaseId : card.releaseId === value),
  carried: (card) => (card.carriedOver ?? 0) > 0,
  stuck: (card) => isStuck(card),
  blocked: (card, value) => (value === 'yes') === Boolean(card.blocked),
  due: (card, value, today) =>
    matchesDue({ dueOn: card.dueOn ?? null, status: card.status }, value, today),
  awaiting: (card) => isAwaitingApproval(card),
  estimate: (card, value) =>
    matchesEstimate(
      {
        estimateMinutes: card.estimateMinutes ?? null,
        estimatePoints: card.estimatePoints ?? null,
        loggedMinutes: card.loggedMinutes ?? 0,
      },
      value,
      card.estimateScale,
    ),
};

/** Whether a card passes the filter on `today` (the asker's day); every set field must match. */
export function matchesFilter(card: Card, filter: BoardFilter, today = localToday()): boolean {
  return FIELDS.every((field) => {
    const value = filter[field];
    return (
      value === undefined ||
      (TESTS[field] as (c: Card, v: string, t: string) => boolean)(card, value, today)
    );
  });
}

/**
 * Mine, one tap: the board narrowed to issues given to `me`, or, when it
 * already is, widened again. Every other filter is left as it was.
 */
export function toggleMine(filter: BoardFilter, me: string): BoardFilter {
  return withField(filter, 'assigneeId', filter.assigneeId === me ? '' : me);
}
