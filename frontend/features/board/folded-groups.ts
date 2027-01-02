'use client';

import type { EstimateScale, Estimates } from '@robis/shared';
import { estimateSum } from '../../lib/estimate.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import { useStoredList } from '../../lib/use-stored-list.ts';
import type { RowGroup, TableGroup } from './table-group.ts';

/**
 * Groups of the table view folded to their heading (a long Done, say), per
 * board and per grouping, on this device only. A folded group's rows are
 * out of the way and out of J and K's path; its heading still counts them.
 */

/** More than any board has groups: a kept list past it is not ours. */
const FOLDED_MAX = 200;

/** What was kept, read back as a list of keys; anything else is nothing folded. */
export function readFoldedGroups(stored: string | null): string[] {
  try {
    const parsed: unknown = JSON.parse(stored ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((k): k is string => typeof k === 'string').slice(0, FOLDED_MAX);
  } catch {
    return [];
  }
}

/**
 * The rows J and K step through: every open group's, in the table's order.
 * The issue in the peek stays in its place even when its group is folded,
 * so J and K there still go on to the next open row.
 */
export function openRows<T extends { id: string }>(
  groups: readonly RowGroup<T>[],
  folded: readonly string[],
  peeked: string | null = null,
): T[] {
  return groups.flatMap((group) =>
    folded.includes(group.key) ? group.rows.filter((row) => row.id === peeked) : group.rows,
  );
}

/**
 * "~6h" for a group whose rows carry estimates, or "13 pts" on a board
 * estimating in points or sizes, in words for the title; null when none do.
 */
export function groupEstimate(
  rows: readonly Estimates[],
  locale: Locale = 'en',
  scale: EstimateScale = 'time',
): { text: string; title: string } | null {
  return estimateSum(rows, scale, locale);
}

const storageKey = (projectId: string, by: TableGroup) => `robis:folded-groups:${projectId}:${by}`;

const parentsKey = (projectId: string) => `robis:folded-parents:${projectId}`;

/**
 * The parents in the table whose sub-issues are folded away, per board on
 * this device; only kept while the table nests them. The same short list of
 * keys as the groups, so it reads back the same way.
 */
export function useFoldedParents(projectId: string, nested: boolean) {
  const { list, toggle, replace } = useStoredList(
    nested ? parentsKey(projectId) : null,
    readFoldedGroups,
  );
  return { folded: list, toggle, replace };
}

/** The folded groups of this board as grouped now. */
export function useFoldedGroups(projectId: string, by: TableGroup | null) {
  const { list, toggle } = useStoredList(by ? storageKey(projectId, by) : null, readFoldedGroups);
  return { folded: list, toggle };
}
