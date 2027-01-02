/**
 * How tall the wide table's rows are: roomy by default, or snug to see more
 * of a long board at once, as the person chose in this browser. Kept as a
 * one-word list so the stored-list helper can hold it.
 */

export const TABLE_ROWS_KEY = 'robis:table-rows';

export type RowHeight = 'snug';

/** What was kept, read safely: anything but the one word means roomy. */
export function readRows(stored: string | null): RowHeight[] {
  if (!stored) return [];
  try {
    const value: unknown = JSON.parse(stored);
    return Array.isArray(value) && value.includes('snug') ? ['snug'] : [];
  } catch {
    return [];
  }
}

/** The table's cells with less room above and below, beating each cell's own padding. */
export const SNUG_CELLS = '[&_td]:py-1';
