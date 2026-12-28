'use client';

import type { IssueStatus } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { statusLabel } from '../../lib/status-names.ts';

/**
 * A folded column, as a slim strip from a wide screen up: its name written
 * down the strip and its count, the whole strip the way to open it again.
 */
export function FoldedStrip({
  column,
  count,
  onShow,
}: {
  column: { key: string; status: IssueStatus; name: string | null };
  count: number;
  onShow: () => void;
}) {
  const { t, plural, locale } = useT();
  const name = column.name ?? statusLabel(column.status, locale);
  return (
    <button
      type="button"
      data-folded={column.key}
      onClick={onShow}
      aria-label={plural('board.showColumn', count, { name })}
      title={t('board.showColumnTitle', { name })}
      className="hidden h-full min-h-40 w-full flex-col items-center gap-2 rounded-md py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft md:flex"
    >
      <span className="tabular-nums text-faint">{count}</span>
      <span className="font-medium [writing-mode:vertical-rl]">{name}</span>
    </button>
  );
}

/**
 * Fold a column away, from a wide screen up. It waits unseen in the
 * column's options (ColumnOptions), whose menu presses it.
 */
export function FoldButton({
  column,
  onFold,
}: {
  column: { status: IssueStatus; name: string | null };
  onFold: () => void;
}) {
  const { t, locale } = useT();
  return (
    <button
      type="button"
      tabIndex={-1}
      onClick={onFold}
      aria-label={t('board.foldColumn', {
        name: column.name ?? statusLabel(column.status, locale),
      })}
      data-menu-label={t('board.foldMenu')}
      className="hidden rounded px-1.5 py-0.5 text-[0.625rem] text-faint md:inline-flex"
    >
      {t('board.fold')}
    </button>
  );
}
