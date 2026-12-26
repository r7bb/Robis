import {
  type EstimateScale,
  estimateValue,
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
  type IssuePriority,
  type IssueStatus,
  TABLE_COLUMNS,
} from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * The table view's order: by one column, one way or the other, or (with no
 * column) the board's own order. A header pressed once sorts the way most
 * asked for (the most urgent and the biggest first, the rest from the
 * start), again the other way, and a third time back to the board's order.
 * An empty cell (no due day, no one assigned) is always last, whichever way.
 * Ties keep the order the rows came in, and the list given is left alone.
 */

export type TableColumn = (typeof TABLE_COLUMNS)[number];

type Direction = 'asc' | 'desc';
export type TableSort = { column: TableColumn; direction: Direction } | null;

/** A column's name, as its header says it, in the chosen language. */
export function columnName(column: TableColumn, locale: Locale = 'en'): string {
  return translate(locale, `table.col.${column}`);
}

/** Which way a column sorts when its header is first pressed. */
const FIRST: Record<TableColumn, Direction> = {
  key: 'asc',
  title: 'asc',
  status: 'asc',
  priority: 'desc',
  assignee: 'asc',
  due: 'asc',
  estimate: 'desc',
  cycle: 'asc',
};

type Params = { get(key: string): string | null };

/** The sort the address asks for (`by=` and `dir=`), or none. */
export function tableSortFromParams(params: Params): TableSort {
  const by = params.get('by');
  if (!(TABLE_COLUMNS as readonly string[]).includes(by ?? '')) return null;
  const column = by as TableColumn;
  const dir = params.get('dir');
  return { column, direction: dir === 'asc' || dir === 'desc' ? dir : FIRST[column] };
}

/** The address keys for a sort; null takes a key out. */
export function tableSortParams(sort: TableSort): { by: string | null; dir: string | null } {
  return sort ? { by: sort.column, dir: sort.direction } : { by: null, dir: null };
}

/** The sort after pressing `column`'s header. */
export function nextTableSort(current: TableSort, column: TableColumn): TableSort {
  if (current?.column !== column) return { column, direction: FIRST[column] };
  if (current.direction === FIRST[column]) {
    return { column, direction: FIRST[column] === 'asc' ? 'desc' : 'asc' };
  }
  return null;
}

/** How a header says its sort to a screen reader. */
export function ariaSort(
  sort: TableSort,
  column: TableColumn,
): 'ascending' | 'descending' | 'none' {
  if (sort?.column !== column) return 'none';
  return sort.direction === 'asc' ? 'ascending' : 'descending';
}

export type TableRow = {
  number: number;
  title: string;
  status: IssueStatus;
  priority: IssuePriority;
  assigneeName: string | null;
  dueOn?: string | null;
  estimateMinutes?: number | null;
  estimatePoints?: number | null;
  cycleId?: string | null;
};

type Value = string | number | null;

/** What a row is sorted by in a column; null for an empty cell. */
function cellValue(
  row: TableRow,
  column: TableColumn,
  cycleOrder: ReadonlyMap<string, number>,
  scale: EstimateScale,
) {
  const values: Record<TableColumn, () => Value> = {
    key: () => row.number,
    title: () => row.title,
    status: () => ISSUE_STATUSES.indexOf(row.status),
    priority: () => ISSUE_PRIORITIES.indexOf(row.priority),
    assignee: () => row.assigneeName ?? null,
    due: () => row.dueOn ?? null,
    estimate: () => estimateValue(row, scale),
    cycle: () => (row.cycleId ? (cycleOrder.get(row.cycleId) ?? null) : null),
  };
  return values[column]();
}

const words = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

function compareValues(a: string | number, b: string | number): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return words.compare(String(a), String(b));
}

/**
 * The rows in the order asked for. `cycleOrder` gives each cycle's place
 * (earliest first), so cycles sort by when they run, not by name.
 */
export function sortRows<T extends TableRow>(
  rows: readonly T[],
  sort: TableSort,
  cycleOrder: ReadonlyMap<string, number> = new Map(),
  /** How the board estimates: its estimate column sorts by minutes or points. */
  scale: EstimateScale = 'time',
): T[] {
  if (!sort) return [...rows];
  const { column, direction } = sort;
  const sign = direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const left = cellValue(a, column, cycleOrder, scale);
    const right = cellValue(b, column, cycleOrder, scale);
    if (left === null || right === null) return (left === null ? 1 : 0) - (right === null ? 1 : 0);
    return sign * compareValues(left, right);
  });
}

/** Below this width (px) the table is a list: eight columns would not fit. */
const LIST_BELOW = 760;
/** From this width up, there is room to write each assignee's name. */
const NAMES_FROM = 1100;

/**
 * How the table is drawn in a box `width` wide: as a list (on a phone, or
 * beside an open chat), as a table with faces only for assignees, or in
 * full. Unmeasured (on the server, on the first paint), a list.
 */
export function tableFit(width: number | null): 'list' | 'compact' | 'full' {
  if (width === null || width < LIST_BELOW) return 'list';
  return width < NAMES_FROM ? 'compact' : 'full';
}
