import type { IssueStatus } from '@robis/shared';

/**
 * The Done column kept short: issues finished within the last two weeks
 * show, and older ones wait behind a quiet "Show 23 older" at its foot,
 * a click away for the session. Nothing is archived; the board still
 * holds every issue, and the column's count is still all of them.
 *
 * The rule, so a filter that narrows the board still finds an old issue:
 * the column is folded only when it holds more than `DONE_FOLD_ABOVE`
 * cards as filtered. A board filtered down to a dozen done issues or
 * fewer shows every one of them, however old. (The board has no text
 * search of its own; the palette's search opens an issue, not the board.)
 *
 * An issue counts as recent when it has no finish time (made or moved
 * here and not yet synced, or a server that has not said) or a finish
 * time that cannot be read, so nothing just moved into Done disappears.
 */

/** How long a finished issue stays in the column, in days. */
export const DONE_WINDOW_DAYS = 14;

/** A Done column with this many cards or fewer is never folded. */
export const DONE_FOLD_ABOVE = 12;

/** The column that folds: Cancelled is not a column on the board. */
const FOLDING_STATUS: IssueStatus = 'DONE';

const DAY_MS = 86_400_000;

export type FoldCard = { status: IssueStatus; completedAt?: string | Date | null };

/** The cards to draw, in the order given, and the Done ones put away. */
type DoneFold<T> = { shown: T[]; folded: T[] };

/** Whether a card was finished more than `windowDays` before `now`. */
export function finishedLongAgo(
  card: FoldCard,
  now: Date,
  windowDays: number = DONE_WINDOW_DAYS,
): boolean {
  if (card.status !== FOLDING_STATUS || !card.completedAt) return false;
  const finished = new Date(card.completedAt).getTime();
  if (Number.isNaN(finished)) return false;
  return finished < now.getTime() - windowDays * DAY_MS;
}

/**
 * The board's cards with the Done column folded: every card not done, and
 * every recent done one, in `shown`; the older done ones in `folded`. With
 * no clock yet (the first paint) or a column at or under `above`, nothing
 * is folded.
 */
export function foldDone<T extends FoldCard>(
  cards: readonly T[],
  {
    now,
    windowDays = DONE_WINDOW_DAYS,
    above = DONE_FOLD_ABOVE,
  }: { now: Date | null; windowDays?: number; above?: number },
): DoneFold<T> {
  const done = cards.filter((card) => card.status === FOLDING_STATUS).length;
  if (!now || done <= above) return { shown: [...cards], folded: [] };
  const old = (card: T) => finishedLongAgo(card, now, windowDays);
  return {
    shown: cards.filter((card) => !old(card)),
    folded: cards.filter(old),
  };
}
