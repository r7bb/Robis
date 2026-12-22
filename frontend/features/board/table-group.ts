import {
  ISSUE_PRIORITIES,
  ISSUE_STATUSES,
  type IssuePriority,
  type IssueStatus,
} from '@robis/shared';
import { STATUS_NAMES } from '../../lib/status-names.ts';

/**
 * The table view in groups: one heading a status, a priority, an assignee
 * or a cycle, with the rows under it in the table's own order (its sort, or
 * the board's). Statuses run as the board's columns do, priorities from the
 * most urgent, people by name and cycles by when they run, with the group
 * of none (no one assigned, no cycle) last. Only groups with rows are made.
 */

export const TABLE_GROUPS = ['status', 'priority', 'assignee', 'cycle'] as const;
export type TableGroup = (typeof TABLE_GROUPS)[number];

export const TABLE_GROUP_NAMES: Record<TableGroup, string> = {
  status: 'Status',
  priority: 'Priority',
  assignee: 'Assignee',
  cycle: 'Cycle',
};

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
const PRIORITY_WORDS: Record<IssuePriority, string> = {
  URGENT: 'Urgent',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
  NONE: 'No priority',
};

const words = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

type Context = {
  cycleNames: ReadonlyMap<string, string>;
  /** Each cycle's place, earliest first. */
  cycleOrder: ReadonlyMap<string, number>;
};

function keyOf(row: GroupedRow, by: TableGroup): string {
  if (by === 'status') return row.status;
  if (by === 'priority') return row.priority;
  if (by === 'assignee') return row.assigneeId ?? NONE;
  return row.cycleId ?? NONE;
}

function labelOf(key: string, first: GroupedRow, by: TableGroup, context: Context): string {
  if (by === 'status') return STATUS_NAMES[key as IssueStatus] ?? key;
  if (by === 'priority') return PRIORITY_WORDS[key as IssuePriority] ?? key;
  if (key === NONE) return by === 'assignee' ? 'No one' : 'No cycle';
  if (by === 'assignee') return first.assigneeName ?? 'Someone';
  return context.cycleNames.get(key) ?? 'A cycle';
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
