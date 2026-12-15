import type { IssueStatus } from './domain.ts';

/**
 * Stuck work: an issue a week or more in progress or in review, counted
 * from its last move (or from when it was filed, if it never moved). One
 * rule for the card's mark, the board's filter and the server's.
 */

/** How long work waits in progress or in review before it counts as stuck. */
export const STUCK_AFTER_DAYS = 7;

/** The columns where waiting means stuck; waiting in Todo is just the queue. */
export const STUCK_STATUSES = [
  'IN_PROGRESS',
  'IN_REVIEW',
] as const satisfies readonly IssueStatus[];

const DAY_MS = 86_400_000;

/** Whole days since `since`, never below nought. */
export function daysSince(since: string | Date, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(since).getTime()) / DAY_MS));
}

/** Whether an issue is stuck now; one with no known start (made offline) is not. */
export function isStuck(
  issue: { status: IssueStatus; statusSince?: string | Date | null },
  now: Date = new Date(),
): boolean {
  return (
    (STUCK_STATUSES as readonly IssueStatus[]).includes(issue.status) &&
    issue.statusSince != null &&
    daysSince(issue.statusSince, now) >= STUCK_AFTER_DAYS
  );
}
