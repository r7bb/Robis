'use client';

import { ISSUE_STATUSES, type IssueStatus } from '@robis/shared';
import { useCallback, useEffect, useState } from 'react';

/**
 * Board columns folded to a slim strip (a long Done, say), per board, on
 * this device only. A folded column still takes a dropped card; only its
 * cards are put out of the way. On a phone, where columns show one at a
 * time, folding does not apply.
 */

/**
 * A column at its ordinary width, and folded. At least 10rem, so four
 * columns sit side by side beside the open chat panel on a laptop screen
 * with every card readable; a wider board scrolls sideways.
 */
export const OPEN_WIDTH = 'minmax(10rem, 1fr)';
const FOLDED_WIDTH = '3rem';

/** The list with `status` folded, or unfolded if it already was. */
export function toggleFolded(folded: readonly IssueStatus[], status: IssueStatus): IssueStatus[] {
  return folded.includes(status) ? folded.filter((s) => s !== status) : [...folded, status];
}

/** The columns' widths for the grid, a folded one slim. */
export function columnTemplate(
  columns: readonly IssueStatus[],
  folded: readonly IssueStatus[],
): string {
  return columns.map((c) => (folded.includes(c) ? FOLDED_WIDTH : OPEN_WIDTH)).join(' ');
}

/** What was kept, read back as known columns only; anything else is nothing folded. */
export function readFolded(stored: string | null): IssueStatus[] {
  try {
    const parsed: unknown = JSON.parse(stored ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((s): s is IssueStatus =>
      (ISSUE_STATUSES as readonly unknown[]).includes(s),
    );
  } catch {
    return [];
  }
}

const storageKey = (projectId: string) => `robis:folded-columns:${projectId}`;

/** The folded columns of this board, read after the first paint so the server's matches. */
export function useFoldedColumns(projectId: string) {
  const [folded, setFolded] = useState<IssueStatus[]>([]);
  useEffect(() => {
    try {
      setFolded(readFolded(localStorage.getItem(storageKey(projectId))));
    } catch {
      setFolded([]);
    }
  }, [projectId]);

  const toggle = useCallback(
    (status: IssueStatus) =>
      setFolded((now) => {
        const next = toggleFolded(now, status);
        try {
          localStorage.setItem(storageKey(projectId), JSON.stringify(next));
        } catch {
          // Blocked storage: folded for now, open again next time.
        }
        return next;
      }),
    [projectId],
  );

  return { folded, toggle };
}
