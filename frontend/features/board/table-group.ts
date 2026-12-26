import {
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
  type IssuePriority,
  type IssueStatus,
  TABLE_GROUPS,
} from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { noPriorityLabel, priorityLabel } from '../../lib/priority-names.ts';
import { statusLabel } from '../../lib/status-names.ts';

/**
 * The table view in groups: one heading a status, a priority, an assignee
 * or a cycle, with the rows under it in the table's own order (its sort, or
 * the board's). Statuses run as the board's columns do, priorities from the
 * most urgent, people by name and cycles by when they run, with the group
 * of none (no one assigned, no cycle) last. Only groups with rows are made.
 */

export type TableGroup = (typeof TABLE_GROUPS)[number];

/** A grouping's name, as the Group by list says it: the name of the column it groups by. */
export function groupName(group: TableGroup, locale: Locale = 'en'): string {
  return translate(locale, `table.col.${group}`);
}

type Params = { get(key: string): string | null };

/** The grouping the address asks for (`grouped=`), or none. */
export function tableGroupFromParams(params: Params): TableGroup | null {
  const asked = params.get('grouped');
  return (TABLE_GROUPS as readonly string[]).includes(asked ?? '') ? (asked as TableGroup) : null;
}

export type GroupedRow = {
  status: IssueStatus;
  priority: IssuePriority;
  assigneeId: string | null;
  assigneeName: string | null;
  cycleId?: string | null;
};

export type RowGroup<T> = { key: string; label: string; rows: T[] };

const NONE = '';

const words = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

type Context = {
  cycleNames: ReadonlyMap<string, string>;
  /** Each cycle's place, earliest first. */
  cycleOrder: ReadonlyMap<string, number>;
  /** The language the headings are in; English unless said. */
  locale?: Locale;
};

function keyOf(row: GroupedRow, by: TableGroup): string {
  if (by === 'status') return row.status;
  if (by === 'priority') return row.priority;
  if (by === 'assignee') return row.assigneeId ?? NONE;
  return row.cycleId ?? NONE;
}

function labelOf(key: string, first: GroupedRow, by: TableGroup, context: Context): string {
  const locale = context.locale ?? 'en';
  if (by === 'status') return statusLabel(first.status, locale);
  if (by === 'priority') {
    return first.priority === 'NONE'
      ? noPriorityLabel(locale)
      : priorityLabel(first.priority, locale);
  }
  if (key === NONE) return translate(locale, by === 'assignee' ? 'table.noOne' : 'table.noCycle');
  if (by === 'assignee') return first.assigneeName ?? translate(locale, 'table.someone');
  return context.cycleNames.get(key) ?? translate(locale, 'table.aCycle');
}

/** Where a group goes: lower first, the group of none after every other. */
function rankOf(group: RowGroup<GroupedRow>, by: TableGroup, context: Context): number {
  if (by === 'status') return ISSUE_STATUSES.indexOf(group.key as IssueStatus);
  if (by === 'priority') {
    return ISSUE_PRIORITIES.length - ISSUE_PRIORITIES.indexOf(group.key as IssuePriority);
  }
  if (group.key === NONE) return Number.POSITIVE_INFINITY;
  return by === 'cycle' ? (context.cycleOrder.get(group.key) ?? Number.MAX_SAFE_INTEGER) : 0;
}

export function groupRows<T extends GroupedRow>(
  rows: readonly T[],
  by: TableGroup,
  context: Context,
): RowGroup<T>[] {
  const groups = new Map<string, RowGroup<T>>();
  for (const row of rows) {
    const key = keyOf(row, by);
    const group = groups.get(key);
    if (group) group.rows.push(row);
    else groups.set(key, { key, label: labelOf(key, row, by, context), rows: [row] });
  }
  return [...groups.values()].sort(
    (a, b) =>
      rankOf(a, by, context) - rankOf(b, by, context) ||
      (by === 'assignee' ? words.compare(a.label, b.label) : 0),
  );
}
