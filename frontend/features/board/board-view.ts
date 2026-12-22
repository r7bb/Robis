/**
 * How a board is shown: as columns (the board), as a table of rows, or on a
 * timeline of weeks. Kept in the address as `view=`, beside the filter, so
 * a link opens the same view; the board, the default, leaves it out. Each
 * view's own settings (the table's sort, the timeline's grouping) ride in
 * the address too, and are dropped on leaving the view they belong to.
 */

export const BOARD_VIEWS = ['board', 'table', 'timeline'] as const;
export type BoardView = (typeof BOARD_VIEWS)[number];

export const VIEW_NAMES: Record<BoardView, string> = {
  board: 'Board',
  table: 'Table',
  timeline: 'Timeline',
};

type Params = { get(key: string): string | null };

/** The address keys each view keeps for itself. */
const OWN_KEYS: Record<BoardView, readonly string[]> = {
  board: [],
  table: ['by', 'dir', 'grouped'],
  timeline: ['group'],
};
const VIEW_KEY = 'view';
const ALL_KEYS = [VIEW_KEY, ...OWN_KEYS.table, ...OWN_KEYS.timeline];

/** The view the address asks for, or the board. */
export function viewFromParams(params: Params): BoardView {
  const asked = params.get(VIEW_KEY);
  return (BOARD_VIEWS as readonly string[]).includes(asked ?? '') ? (asked as BoardView) : 'board';
}

/**
 * A query with the view's keys from `from` added, so a change of filter or
 * order keeps the view it was made in. A new list; `query` is left alone.
 */
export function keepView(query: string, from: Params): string {
  const next = new URLSearchParams(query);
  for (const key of ALL_KEYS) {
    const value = from.get(key);
    if (value !== null) next.set(key, value);
  }
  return next.toString();
}

/** The query for showing `view`: the rest kept, other views' settings dropped. */
export function switchView(search: string, view: BoardView): string {
  const next = new URLSearchParams(search);
  for (const key of ALL_KEYS) {
    if (!OWN_KEYS[view].includes(key)) next.delete(key);
  }
  if (view !== 'board') next.set(VIEW_KEY, view);
  return next.toString();
}

/** The query with some keys set, or taken out where the value is null; the rest kept. */
export function withParams(search: string, changes: Record<string, string | null>): string {
  const next = new URLSearchParams(search);
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) next.delete(key);
    else next.set(key, value);
  }
  return next.toString();
}
