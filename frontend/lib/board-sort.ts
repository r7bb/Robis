import {
  BOARD_SORTS,
  type EstimateScale,
  estimateValue,
  ISSUE_PRIORITIES,
  type IssuePriority,
} from '@robis/shared';
import type { Locale } from './i18n/locales.ts';
import { translate } from './i18n/translate.ts';

/**
 * How a board's columns are ordered: by hand (the order cards were dragged
 * into, the default), or by priority, estimate, due day, newest, what
 * holds up the most open work, or what the most customers asked for. Kept in
 * the address as `sort=`, beside the filter, so a sorted board is a link.
 * Ties stay in hand order; a sort returns a new list and leaves the one
 * given alone.
 */

export type BoardSort = (typeof BOARD_SORTS)[number];

/** An order's name, as the Order list says it, in the chosen language. */
export function sortName(sort: BoardSort, locale: Locale = 'en'): string {
  return translate(locale, `board.sort.${sort}`);
}

type Sortable = {
  id: string;
  priority: IssuePriority;
  estimateMinutes?: number | null;
  estimatePoints?: number | null;
  dueOn?: string | null;
  number: number;
  /** The customers who asked for it; absent for a card made offline. */
  customerIds?: readonly string[];
};

/** The sort the address asks for, or by hand. */
export function sortFromParams(params: { get(key: string): string | null }): BoardSort {
  const asked = params.get('sort');
  return (BOARD_SORTS as readonly string[]).includes(asked ?? '') ? (asked as BoardSort) : 'manual';
}

/** Most urgent first. */
const rank = (priority: IssuePriority) => -ISSUE_PRIORITIES.indexOf(priority);

/** For each card others wait on, what waits on it; the board learns this apart. */
type Holding = ReadonlyMap<string, readonly unknown[]>;

const NOTHING_HELD: Holding = new Map();

const byPriority = (a: Sortable, b: Sortable) => rank(a.priority) - rank(b.priority);

/** How many customers asked for a card. */
const asked = (card: Sortable) => card.customerIds?.length ?? 0;

const COMPARE: Record<
  Exclude<BoardSort, 'manual'>,
  (a: Sortable, b: Sortable, holding: Holding, scale: EstimateScale) => number
> = {
  priority: byPriority,
  // The biggest first, on the board's own scale; with no estimate, last.
  estimate: (a, b, _holding, scale) =>
    (estimateValue(b, scale) ?? -1) - (estimateValue(a, scale) ?? -1),
  // The soonest first; with no due day, last.
  due: (a, b) => (a.dueOn ?? '9999-12-31').localeCompare(b.dueOn ?? '9999-12-31'),
  newest: (a, b) => b.number - a.number,
  // What frees the most waiting work first, then the most urgent.
  holding: (a, b, holding) =>
    (holding.get(b.id)?.length ?? 0) - (holding.get(a.id)?.length ?? 0) || byPriority(a, b),
  // What the most customers asked for first, then the most urgent.
  requested: (a, b) => asked(b) - asked(a) || byPriority(a, b),
};

/** The cards in the order asked for; `Array.prototype.sort` is stable, so ties keep hand order. */
export function sortCards<T extends Sortable>(
  cards: readonly T[],
  sort: BoardSort,
  holding: Holding = NOTHING_HELD,
  /** How the board estimates: the estimate order reads minutes or points by it. */
  scale: EstimateScale = 'time',
): T[] {
  if (sort === 'manual') return [...cards];
  const compare = COMPARE[sort];
  return [...cards].sort((a, b) => compare(a, b, holding, scale));
}
