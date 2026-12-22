'use client';

import { TABLE_COLUMNS } from '@robis/shared';
import { useStoredList } from '../../lib/use-stored-list.ts';
import type { TableColumn } from './table-sort.ts';

/**
 * The table view's columns, some hidden (no estimates kept, say, or no
 * cycles run), per board on this device only. The key and title always
 * show: without them a row says nothing. The phone's list has its own few
 * columns and is not changed.
 */

export const HIDEABLE_COLUMNS: readonly TableColumn[] = TABLE_COLUMNS.filter(
  (column) => column !== 'key' && column !== 'title',
);

/** What was kept, read back as hideable columns only; anything else is nothing hidden. */
export function readHiddenColumns(stored: string | null): TableColumn[] {
  try {
    const parsed: unknown = JSON.parse(stored ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return HIDEABLE_COLUMNS.filter((column) => parsed.includes(column));
  } catch {
    return [];
  }
}

/** The columns shown, in the table's order. */
export function shownColumns(hidden: readonly TableColumn[]): TableColumn[] {
  return TABLE_COLUMNS.filter((column) => !hidden.includes(column));
}

/** The columns hidden on this board, and a way to hide or show one. */
export function useHiddenColumns(projectId: string) {
  const { list, toggle } = useStoredList(`robis:table-columns:${projectId}`, readHiddenColumns);
  return { hidden: list, toggle };
}
