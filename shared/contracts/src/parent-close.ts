import { isClosed } from './domain.ts';

/**
 * A board's "close the parent when every sub-issue is done" (Linear's team
 * setting): when one of a parent's sub-issues is finished, the parent moves
 * to done by itself if the rest are finished too. The rule is kept here,
 * apart from the database, so it is tested on its own.
 */

/**
 * How many levels up one change may close: a sub-issue's parent, then its
 * grandparent, and so on. Real plans are a few levels deep; past this, the
 * ancestors are left as they are rather than held in one long transaction.
 */
export const PARENT_CLOSE_LEVELS_MAX = 10;

/**
 * Whether a parent should move to done: every sub-issue is done or
 * cancelled, at least one of them done (all cancelled is work dropped, not
 * finished), and the parent itself is still open. A parent with no
 * sub-issues is left alone.
 */
export function shouldCloseParent(
  subIssueStatuses: readonly string[],
  parentStatus: string,
): boolean {
  if (isClosed(parentStatus)) return false;
  if (subIssueStatuses.length === 0) return false;
  return subIssueStatuses.every((status) => isClosed(status)) && subIssueStatuses.includes('DONE');
}
