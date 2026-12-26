import { ISSUE_STATUSES, type IssueStatus } from '@robis/shared';

/**
 * The plain decisions behind marking an issue a duplicate, kept apart from
 * the route so they are tested without a database.
 */

/**
 * The customers whose requests move from a duplicate to its original:
 * each not on the original already (that one keeps its own note), in the
 * order given, and no more than the original has room for. Any left stay
 * on the duplicate, so nothing anyone wrote is lost.
 */
export function requestsToMove(
  fromDuplicate: readonly string[],
  onOriginal: readonly string[],
  perIssueMax: number,
): string[] {
  const there = new Set(onOriginal);
  const room = Math.max(0, perIssueMax - there.size);
  return fromDuplicate.filter((customerId) => !there.has(customerId)).slice(0, room);
}

const isStatus = (value: unknown): value is IssueStatus =>
  typeof value === 'string' && (ISSUE_STATUSES as readonly string[]).includes(value);

/**
 * Where an issue goes when it is no longer a duplicate: back to the status
 * it had before it was marked, if it is still the Cancelled the mark gave
 * it and that status is known and open. Null to leave it where it is: moved
 * since by someone, or cancelled before it was ever marked.
 */
export function statusAfterUnmark(current: IssueStatus, was: unknown): IssueStatus | null {
  if (current !== 'CANCELED' || !isStatus(was) || was === 'CANCELED') return null;
  return was;
}

/** What the mark's trail entry kept of the status before, from its stored payload. */
export function statusBeforeMark(payload: string | undefined): unknown {
  if (!payload) return null;
  try {
    return (JSON.parse(payload) as { was?: unknown }).was ?? null;
  } catch {
    return null;
  }
}
