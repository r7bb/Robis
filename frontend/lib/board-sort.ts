import { ISSUE_PRIORITIES, type IssuePriority } from '@robis/shared';

/**
 * How a board's columns are ordered: by hand (the order cards were dragged
 * into, the default), or by priority, estimate, due day or newest. Kept in
 * the address as `sort=`, beside the filter, so a sorted board is a link.
 * Ties stay in hand order; a sort returns a new list and leaves the one
 * given alone.
 */

export const BOARD_SORTS = ['manual', 'priority', 'estimate', 'due', 'newest'] as const;
export type BoardSort = (typeof BOARD_SORTS)[number];

export const SORT_NAMES: Record<BoardSort, string> = {
  manual: 'By hand',
  priority: 'Priority',
  estimate: 'Estimate',
  due: 'Due day',
  newest: 'Newest',
};

type Sortable = {
  priority: IssuePriority;
  estimateMinutes?: number | null;
  dueOn?: string | null;
  number: number;
};

/** The sort the address asks for, or by hand. */
export function sortFromParams(params: { get(key: string): string | null }): BoardSort {
  const asked = params.get('sort');
  return (BOARD_SORTS as readonly string[]).includes(asked ?? '') ? (asked as BoardSort) : 'manual';
}

/** Most urgent first. */
const rank = (priority: IssuePriority) => -ISSUE_PRIORITIES.indexOf(priority);

const COMPARE: Record<Exclude<BoardSort, 'manual'>, (a: Sortable, b: Sortable) => number> = {
  priority: (a, b) => rank(a.priority) - rank(b.priority),
  // The biggest first; with no estimate, last.
  estimate: (a, b) => (b.estimateMinutes ?? -1) - (a.estimateMinutes ?? -1),
  // The soonest first; with no due day, last.
  due: (a, b) => (a.dueOn ?? '9999-12-31').localeCompare(b.dueOn ?? '9999-12-31'),
  newest: (a, b) => b.number - a.number,
};

/** The cards in the order asked for; `Array.prototype.sort` is stable, so ties keep hand order. */
export function sortCards<T extends Sortable>(cards: readonly T[], sort: BoardSort): T[] {
  if (sort === 'manual') return [...cards];
  return [...cards].sort(COMPARE[sort]);
}
