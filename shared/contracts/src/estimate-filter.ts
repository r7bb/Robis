/**
 * The board's estimate filter: issues with an estimate, issues without one,
 * and issues over theirs, with more time logged than estimated. The same
 * test on the device and on the server, so a filtered board and the list it
 * pages through agree.
 */

export const ESTIMATE_FILTERS = ['set', 'none', 'over'] as const;
export type EstimateFilter = (typeof ESTIMATE_FILTERS)[number];

/** Whether an issue passes the estimate filter; exactly on the estimate is not over it. */
export function matchesEstimate(
  issue: { estimateMinutes: number | null; loggedMinutes: number },
  estimate: EstimateFilter,
): boolean {
  if (estimate === 'none') return issue.estimateMinutes === null;
  if (issue.estimateMinutes === null) return false;
  return estimate === 'set' || issue.loggedMinutes > issue.estimateMinutes;
}
