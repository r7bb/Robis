/**
 * The board's estimate filter: issues with an estimate, issues without one,
 * and issues over theirs, with more time logged than estimated. The same
 * test on the device and on the server, so a filtered board and the list it
 * pages through agree. On a board estimating in points or sizes it reads
 * the points; points are not time, so no issue there is over its estimate.
 */

import { type EstimateScale, estimateValue } from './estimate-scale.ts';

export const ESTIMATE_FILTERS = ['set', 'none', 'over'] as const;
export type EstimateFilter = (typeof ESTIMATE_FILTERS)[number];

/** Whether an issue passes the estimate filter; exactly on the estimate is not over it. */
export function matchesEstimate(
  issue: { estimateMinutes: number | null; estimatePoints?: number | null; loggedMinutes: number },
  estimate: EstimateFilter,
  scale: EstimateScale = 'time',
): boolean {
  const value = estimateValue(issue, scale);
  if (estimate === 'none') return value === null;
  if (value === null) return false;
  if (estimate === 'set') return true;
  return scale === 'time' && issue.loggedMinutes > value;
}
