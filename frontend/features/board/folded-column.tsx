'use client';

import type { IssueStatus } from '@robis/shared';
import { STATUS_NAMES } from '../../lib/status-names.ts';

/**
 * A folded column, as a slim strip from a wide screen up: its name written
 * down the strip and its count, the whole strip the way to open it again.
 */
export function FoldedStrip({
  status,
  count,
  onShow,
}: {
  status: IssueStatus;
  count: number;
  onShow: () => void;
}) {
  return (
    <button
      type="button"
      data-folded={status}
      onClick={onShow}
      aria-label={`Show the ${STATUS_NAMES[status]} column, ${count} ${count === 1 ? 'card' : 'cards'}`}
      title={`Show ${STATUS_NAMES[status]}`}
      className="hidden h-full min-h-40 w-full flex-col items-center gap-2 rounded-md py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft md:flex"
    >
      <span className="tabular-nums text-faint">{count}</span>
      <span className="font-medium [writing-mode:vertical-rl]">{STATUS_NAMES[status]}</span>
    </button>
  );
}

/**
 * Fold a column away, from a wide screen up. It waits unseen in the
 * column's options (ColumnOptions), whose menu presses it.
 */
export function FoldButton({ status, onFold }: { status: IssueStatus; onFold: () => void }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      onClick={onFold}
      aria-label={`Fold the ${STATUS_NAMES[status]} column`}
      data-menu-label="Fold column"
      className="hidden rounded px-1.5 py-0.5 text-[10px] text-faint md:inline-flex"
    >
      Fold
    </button>
  );
}
