/**
 * The table with sub-issues under their parent (`nested=yes`): each
 * sub-issue follows its parent, and its own sub-issues follow it, in the
 * table's order among brothers and sisters. A sub-issue whose parent is not
 * in the same list (filtered out, on another board, or in another group)
 * stays where the table put it. A parent can fold its sub-issues away,
 * remembered per board on this device. No React here.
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

/** Where a sub-issue sits: how deep, and the parent it follows. */
export type NestPlace = { depth: number; parentKey: string; parentId: string };

type Nestable = { id: string; key: string; parentId?: string | null };

/** What the table needs to draw nested rows: where each sits, and what folds. */
export type NestView = {
  places: ReadonlyMap<string, NestPlace>;
  /** How many rows sit under each parent, at any depth; parents only. */
  below: ReadonlyMap<string, number>;
  /** The parents folded, by id. */
  folded: readonly string[];
  /** The rows out of sight under a folded parent. */
  away: ReadonlySet<string>;
  /** How many rows are out of sight under each folded parent. */
  hidden: ReadonlyMap<string, number>;
  onFold: (id: string) => void;
  /** Folds every parent, or opens them all once every one is folded. */
  onFoldAll: () => void;
};

/**
 * The rows with each sub-issue after its parent, where each nested one
 * sits, and how many rows sit under each parent. Every row is kept: in a loop of parents (which the server refuses,
 * but a list being synced might briefly hold), the first is put at the top
 * level and the rest under it.
 */
export function nestRows<T extends Nestable>(
  rows: readonly T[],
): { rows: T[]; places: Map<string, NestPlace>; below: Map<string, number> } {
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
  const below = new Map<string, number>();
  const placed = new Set<string>();
  const visit = (row: T, depth: number, parent: T | null) => {
    if (placed.has(row.id)) return;
    placed.add(row.id);
    ordered.push(row);
    if (parent !== null) {
      places.set(row.id, {
        depth: Math.min(depth, MAX_INDENT),
        parentKey: parent.key,
        parentId: parent.id,
      });
    }
    const before = ordered.length;
    for (const child of children.get(row.id) ?? []) visit(child, depth + 1, row);
    const under = ordered.length - before;
    if (under > 0) below.set(row.id, under);
  };
  for (const row of rows) {
    const parent = row.parentId;
    const top = !parent || parent === row.id || !byId.has(parent);
    if (top) visit(row, 0, null);
  }
  // Only rows in a loop are left: the first of each starts it at the top level.
  for (const row of rows) visit(row, 0, null);
  return { rows: ordered, places, below };
}

/**
 * The rows out of sight because a parent above them is folded. The rows
 * under a parent come straight after it (see nestRows), so a folded one
 * puts away the next `below` rows. The issue in the peek stays, so J and K
 * there still go on to the next row shown.
 */
export function foldedAway(
  rows: readonly { id: string }[],
  below: ReadonlyMap<string, number>,
  folded: readonly string[],
  peeked: string | null = null,
): Set<string> {
  const shut = new Set(folded);
  const away = new Set<string>();
  rows.forEach((row, index) => {
    const under = below.get(row.id) ?? 0;
    if (under === 0 || !shut.has(row.id)) return;
    for (const hidden of rows.slice(index + 1, index + 1 + under)) {
      if (hidden.id !== peeked) away.add(hidden.id);
    }
  });
  return away;
}

/** What an arrow key does on a row of the nested table. */
export type FoldMove = { kind: 'fold' | 'unfold' | 'parent'; id: string };

/**
 * The tree's arrow keys on a focused row: Left folds a parent whose
 * sub-issues are shown, or else goes up to the row's parent; Right brings
 * a folded parent's sub-issues back. Null when the key has nothing to do,
 * so it keeps its usual job.
 */
export function foldKey(
  key: string,
  id: string,
  nest: Pick<NestView, 'places' | 'below' | 'folded'>,
): FoldMove | null {
  const isParent = nest.below.has(id);
  const open = isParent && !nest.folded.includes(id);
  if (key === 'ArrowRight') return isParent && !open ? { kind: 'unfold', id } : null;
  if (key !== 'ArrowLeft') return null;
  if (open) return { kind: 'fold', id };
  const parent = nest.places.get(id)?.parentId;
  return parent ? { kind: 'parent', id: parent } : null;
}

/** Whether every parent in the table has its sub-issues folded away. */
export function everyFolded(
  below: ReadonlyMap<string, number>,
  folded: readonly string[],
): boolean {
  if (below.size === 0) return false;
  const shut = new Set(folded);
  return [...below.keys()].every((id) => shut.has(id));
}

/**
 * The folded list after Fold all: every parent added, or, once every one
 * is folded, every one taken out. Ids not in the table now are left alone.
 */
export function foldAllNext(
  below: ReadonlyMap<string, number>,
  folded: readonly string[],
): string[] {
  if (everyFolded(below, folded)) return folded.filter((id) => !below.has(id));
  const more = [...below.keys()].filter((id) => !folded.includes(id));
  return [...folded, ...more];
}

/**
 * How many rows are out of sight under each parent: all of them when it is
 * folded, less the issue in the peek, which stays. Parents with none away
 * are left out, so a fold that only hides the peeked row says nothing.
 */
export function hiddenUnder(
  rows: readonly { id: string }[],
  below: ReadonlyMap<string, number>,
  away: ReadonlySet<string>,
): Map<string, number> {
  const hidden = new Map<string, number>();
  rows.forEach((row, index) => {
    const under = below.get(row.id) ?? 0;
    const count = rows.slice(index + 1, index + 1 + under).filter((r) => away.has(r.id)).length;
    if (count > 0 && !away.has(row.id)) hidden.set(row.id, count);
  });
  return hidden;
}
