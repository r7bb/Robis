import { z } from 'zod';

/**
 * How a board is laid out, beside what it shows: as columns, a table, a
 * timeline or a graph, and each one's own settings (the board's order, the
 * table's sort, grouping and sub-issues under their parent, the timeline's rows). It lives in the page's address,
 * and a saved view keeps it with its filter, so a view opens as it was kept.
 */

export const BOARD_VIEWS = ['board', 'table', 'timeline', 'graph'] as const;
export const BOARD_SORTS = [
  'manual',
  'priority',
  'estimate',
  'due',
  'newest',
  'holding',
  'requested',
] as const;
export const TABLE_COLUMNS = [
  'key',
  'title',
  'status',
  'priority',
  'assignee',
  'due',
  'estimate',
  'cycle',
] as const;
export const TABLE_GROUPS = ['status', 'priority', 'assignee', 'cycle'] as const;
export const TIMELINE_GROUPS = ['assignee', 'status'] as const;

/** Each setting under the address key it is kept as. */
export const boardLayoutSchema = z.object({
  view: z.enum(BOARD_VIEWS).optional(),
  sort: z.enum(BOARD_SORTS).optional(),
  by: z.enum(TABLE_COLUMNS).optional(),
  dir: z.enum(['asc', 'desc']).optional(),
  grouped: z.enum(TABLE_GROUPS).optional(),
  /** The table with each sub-issue under its parent. */
  nested: z.enum(['yes']).optional(),
  group: z.enum(TIMELINE_GROUPS).optional(),
});
export type BoardLayout = z.infer<typeof boardLayoutSchema>;

/** The address keys a layout is kept under, in a fixed order. */
export const BOARD_LAYOUT_KEYS = Object.keys(boardLayoutSchema.shape) as (keyof BoardLayout)[];

/**
 * A layout with only what its view uses and nothing that is a default: no
 * board view, order by hand or timeline by assignee, no table settings off
 * the table. Its keys come in a fixed order, so two can be compared as text.
 */
export function plainLayout(layout: BoardLayout): BoardLayout {
  const view = layout.view === 'board' ? undefined : layout.view;
  const table = view === 'table';
  const by = table ? layout.by : undefined;
  const plain: BoardLayout = {
    view,
    sort: layout.sort === 'manual' ? undefined : layout.sort,
    by,
    dir: by ? layout.dir : undefined,
    grouped: table ? layout.grouped : undefined,
    nested: table ? layout.nested : undefined,
    group: view === 'timeline' && layout.group === 'status' ? 'status' : undefined,
  };
  return Object.fromEntries(
    BOARD_LAYOUT_KEYS.flatMap((key) => (plain[key] === undefined ? [] : [[key, plain[key]]])),
  ) as BoardLayout;
}

/** Whether a layout is anything but the plain board in hand order. */
export function isLaidOut(layout: BoardLayout): boolean {
  return Object.keys(plainLayout(layout)).length > 0;
}
