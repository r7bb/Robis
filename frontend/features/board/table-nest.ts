/**
 * The table with sub-issues under their parent (`nested=yes`): each
 * sub-issue follows its parent, and its own sub-issues follow it, in the
 * table's order among brothers and sisters. A sub-issue whose parent is not
 * in the same list (filtered out, on another board, or in another group)
 * stays where the table put it. No React here.
 */

export const NESTED_PARAM = 'nested';
export const NESTED_YES = 'yes';

/** Deeper than this, a row is indented no further, so the title keeps its room. */
export const MAX_INDENT = 3;

type Params = { get(key: string): string | null };

/** Whether the address asks for sub-issues under their parent. */
export function tableNestedFromParams(params: Params): boolean {
  return params.get(NESTED_PARAM) === NESTED_YES;
}

/** Where a sub-issue sits: how deep, and the key of the parent it follows. */
export type NestPlace = { depth: number; parentKey: string };

type Nestable = { id: string; key: string; parentId?: string | null };

/**
 * The rows with each sub-issue after its parent, and where each nested one
 * sits. Every row is kept: in a loop of parents (which the server refuses,
 * but a list being synced might briefly hold), the first is put at the top
 * level and the rest under it.
 */
export function nestRows<T extends Nestable>(
  rows: readonly T[],
): { rows: T[]; places: Map<string, NestPlace> } {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const children = new Map<string, T[]>();
  for (const row of rows) {
    const parent = row.parentId;
    if (!parent || parent === row.id || !byId.has(parent)) continue;
    // Built here and only read after, so pushing in place is safe and keeps it linear.
    const siblings = children.get(parent);
    if (siblings) siblings.push(row);
    else children.set(parent, [row]);
  }
  const ordered: T[] = [];
  const places = new Map<string, NestPlace>();
  const placed = new Set<string>();
  const visit = (row: T, depth: number, parentKey: string | null) => {
    if (placed.has(row.id)) return;
    placed.add(row.id);
    ordered.push(row);
    if (parentKey !== null) places.set(row.id, { depth: Math.min(depth, MAX_INDENT), parentKey });
    for (const child of children.get(row.id) ?? []) visit(child, depth + 1, row.key);
  };
  for (const row of rows) {
    const parent = row.parentId;
    const top = !parent || parent === row.id || !byId.has(parent);
    if (top) visit(row, 0, null);
  }
  // Only rows in a loop are left: the first of each starts it at the top level.
  for (const row of rows) visit(row, 0, null);
  return { rows: ordered, places };
}
