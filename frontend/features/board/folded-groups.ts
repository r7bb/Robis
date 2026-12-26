'use client';

import { durationText } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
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

/** "~6h" for a group whose rows carry estimates, in words for the title; null when none do. */
export function groupEstimate(
  rows: readonly { estimateMinutes?: number | null }[],
  locale: Locale = 'en',
): { text: string; title: string } | null {
  const total = rows.reduce((sum, row) => sum + (row.estimateMinutes ?? 0), 0);
  if (total <= 0) return null;
  const time = durationText(total);
  return { text: `~${time}`, title: translate(locale, 'estimate.inAll', { time }) };
}

const storageKey = (projectId: string, by: TableGroup) => `robis:folded-groups:${projectId}:${by}`;

/** The folded groups of this board as grouped now. */
export function useFoldedGroups(projectId: string, by: TableGroup | null) {
  const { list, toggle } = useStoredList(by ? storageKey(projectId, by) : null, readFoldedGroups);
  return { folded: list, toggle };
}
