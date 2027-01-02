import {
  BOARD_LAYOUT_KEYS,
  BOARD_VIEWS,
  type BoardLayout,
  boardLayoutSchema,
  plainLayout,
} from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { GRAPH_FOCUS_PARAM } from '../../lib/links.ts';
import { COLUMN_PARAM } from './column-strip.ts';
import { NESTED_PARAM } from './table-nest.ts';

/**
 * How a board is shown: as columns (the board), as a table of rows, on a
 * timeline of weeks, or as a graph of what waits on what. Kept in the
 * address as `view=`, beside the filter, so a link opens the same view; the
 * board, the default, leaves it out. Each view's own settings (the table's
 * sort, the timeline's grouping, the graph's issue in focus) ride in the
 * address too, and are dropped on leaving the view they belong to.
 */

export type BoardView = (typeof BOARD_VIEWS)[number];

/** A view's name, as its tab says it, in the chosen language. */
export function viewName(view: BoardView, locale: Locale = 'en'): string {
  return translate(locale, `board.view.${view}`);
}

type Params = { get(key: string): string | null };

/** The address keys each view keeps for itself. */
const OWN_KEYS: Record<BoardView, readonly string[]> = {
  // The column a phone shows (use-opening-column.ts).
  board: [COLUMN_PARAM],
  table: ['by', 'dir', 'grouped', NESTED_PARAM],
  timeline: ['group'],
  graph: [GRAPH_FOCUS_PARAM],
};
const VIEW_KEY = 'view';
const ALL_KEYS = [
  VIEW_KEY,
  ...OWN_KEYS.board,
  ...OWN_KEYS.table,
  ...OWN_KEYS.timeline,
  ...OWN_KEYS.graph,
];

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

/**
 * The layout the address shows, with only what its view uses; a value that
 * is not one (an old link, a mangled word) is left out, not an error.
 */
export function layoutFromParams(params: Params): BoardLayout {
  const read: Record<string, string> = {};
  for (const key of BOARD_LAYOUT_KEYS) {
    const value = params.get(key);
    if (value !== null && boardLayoutSchema.shape[key].safeParse(value).success) read[key] = value;
  }
  return plainLayout(read as BoardLayout);
}

/** The address changes that show `layout`: each of its keys set, every other layout key taken out. */
export function layoutParams(layout: BoardLayout): Record<string, string | null> {
  const plain = plainLayout(layout);
  return Object.fromEntries(BOARD_LAYOUT_KEYS.map((key) => [key, plain[key] ?? null]));
}
