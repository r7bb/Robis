/**
 * How far along a milestone is, from the issues counting towards it: the
 * cancelled left out, as a cycle counts them, so dropping work never makes
 * a milestone look further from done. Shared by the API, which sends it,
 * and the web app, which says it in words.
 */

export type MilestoneCounts = {
  /** Its issues, the cancelled left out. */
  total: number;
  /** Of those, the done. */
  done: number;
};

/** Done of all as a whole percentage, 0 with nothing to do; never 100 until all are done. */
export function doneShare({ total, done }: MilestoneCounts): number {
  if (total <= 0) return 0;
  const share = Math.round((done / total) * 100);
  return done < total ? Math.min(share, 99) : 100;
}

/**
 * Past its day with work still open: the day it was aimed at is before
 * `today` (both calendar days, `2026-12-26`) and not everything is done. A
 * milestone with no day, or nothing left to do, is never overdue.
 */
export function isOverdue(
  milestone: { targetOn: string | null } & MilestoneCounts,
  today: string,
): boolean {
  if (!milestone.targetOn) return false;
  return milestone.targetOn < today && milestone.done < milestone.total;
}
