'use client';

import type { IssueStatus } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { DONE_WINDOW_DAYS } from './done-fold.ts';
import type { DoneFoldState } from './use-done-fold.ts';

type Fold = Omit<DoneFoldState<unknown>, 'visible'>;

const SHOW_WORDS = { column: 'board.showOlderDone', table: 'board.showOlderDoneRows' } as const;
const FOLD_WORDS = { column: 'board.foldOlderDone', table: 'board.foldOlderDoneRows' } as const;

/**
 * The quiet line at the foot of the Done column (and below the table):
 * "Show 23 older" while the issues finished more than two weeks ago are
 * folded away, "Fold 23 older away" once they are out, to put them back.
 */
function DoneFoldButton({ fold, where }: { fold: Fold; where: 'column' | 'table' }) {
  const { plural } = useT();
  const count = fold.older;
  return (
    <button
      type="button"
      onClick={fold.toggle}
      aria-expanded={fold.open}
      data-done-fold={fold.open ? 'open' : 'folded'}
      data-done-folded-count={count}
      className="flex min-h-11 w-full items-center rounded-md px-2 py-1.5 text-left text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:min-h-8"
    >
      {plural(fold.open ? FOLD_WORDS[where] : SHOW_WORDS[where], count)}
      {/* Said after the words shown, so a reader hears which ones are older. */}
      <span className="sr-only">
        {plural('board.olderDoneWhy', count, { days: DONE_WINDOW_DAYS })}
      </span>
    </button>
  );
}

/** The foot of a column's list: the line in the Done column, nothing in the others. */
export function DoneFoldFoot({ status, fold }: { status: IssueStatus; fold: Fold }) {
  if (status !== 'DONE' || fold.older === 0) return null;
  return (
    <li>
      <DoneFoldButton fold={fold} where="column" />
    </li>
  );
}

/** Below the table, where no Done column says which issues are meant. */
export function DoneFoldBelowTable({ fold }: { fold: Fold }) {
  if (fold.older === 0) return null;
  return (
    <div className="mt-2 max-w-xs">
      <DoneFoldButton fold={fold} where="table" />
    </div>
  );
}
