'use client';

import { durationText } from '@robis/shared';
import { useCallback, useEffect, useState } from 'react';
import type { RowGroup, TableGroup } from './table-group.ts';

/**
 * Groups of the table view folded to their heading (a long Done, say), per
 * board and per grouping, on this device only. A folded group's rows are
 * out of the way and out of J and K's path; its heading still counts them.
 */

/** More than any board has groups: a kept list past it is not ours. */
const FOLDED_MAX = 200;

/** The list with `key` folded, or unfolded if it already was. */
export function toggleGroup(folded: readonly string[], key: string): string[] {
  return folded.includes(key) ? folded.filter((k) => k !== key) : [...folded, key];
}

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

/** The rows J and K step through: every open group's, in the table's order. */
export function openRows<T>(groups: readonly RowGroup<T>[], folded: readonly string[]): T[] {
  return groups.flatMap((group) => (folded.includes(group.key) ? [] : group.rows));
}

/** "~6h" for a group whose rows carry estimates, in words for the title; null when none do. */
export function groupEstimate(
  rows: readonly { estimateMinutes?: number | null }[],
): { text: string; title: string } | null {
  const total = rows.reduce((sum, row) => sum + (row.estimateMinutes ?? 0), 0);
  if (total <= 0) return null;
  return { text: `~${durationText(total)}`, title: `${durationText(total)} estimated in all` };
}

const storageKey = (projectId: string, by: TableGroup) => `robis:folded-groups:${projectId}:${by}`;

/** The folded groups of this board as grouped now, read after the first paint. */
export function useFoldedGroups(projectId: string, by: TableGroup | null) {
  const [folded, setFolded] = useState<string[]>([]);
  useEffect(() => {
    if (!by) {
      setFolded([]);
      return;
    }
    try {
      setFolded(readFoldedGroups(localStorage.getItem(storageKey(projectId, by))));
    } catch {
      setFolded([]);
    }
  }, [projectId, by]);

  const toggle = useCallback(
    (key: string) =>
      setFolded((now) => {
        const next = toggleGroup(now, key);
        if (!by) return next;
        try {
          localStorage.setItem(storageKey(projectId, by), JSON.stringify(next));
        } catch {
          // Blocked storage: folded for now, open again next time.
        }
        return next;
      }),
    [projectId, by],
  );

  return { folded, toggle };
}
