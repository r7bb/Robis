import type { IssueStatus } from './domain.ts';
import { can, type Permission, type Role } from './rbac.ts';

/**
 * Approval before done: a board can ask that work is approved before it
 * counts as Done. Moved to Done there by any path (a drag, the API, a bulk
 * change, a rule, an agent, a change made offline), an issue goes to In
 * review instead, awaiting approval, and its approvers are told. An
 * approver approves it (to Done) or sends it back (to In progress, with a
 * reason). Kept apart from the database and the screen, so the API, the
 * issue page and the tests agree on who may approve.
 */

/** The most people one board names to approve its work. */
export const APPROVERS_MAX = 20;

/** The longest reason for sending work back. */
export const SEND_BACK_REASON_MAX = 2000;

/** Why a move to Done went to In review instead, as the trail keeps it. */
export const APPROVAL_REASON = 'awaiting_approval';

/** Where work waits for approval, and where it goes back to. */
export const AWAITING_STATUS: IssueStatus = 'IN_REVIEW';
export const SENT_BACK_STATUS: IssueStatus = 'IN_PROGRESS';

/**
 * Whether a move asks for approval instead of reaching Done: the board
 * asks for it, the move is into Done, and the issue is not there already.
 */
export function asksApproval(
  requireApproval: boolean,
  from: IssueStatus,
  to: IssueStatus | undefined,
): boolean {
  return requireApproval && to === 'DONE' && from !== 'DONE';
}

/** Waiting for approval: asked for, and still in review. */
export function isAwaitingApproval(issue: {
  status: IssueStatus;
  approvalAskedAt?: string | Date | null;
}): boolean {
  return Boolean(issue.approvalAskedAt) && issue.status === AWAITING_STATUS;
}

/**
 * Who approves a board's work: the people it names who still may, or with
 * nobody named (or none of them still here), any admin of the workspace.
 */
export function approversOf(named: readonly string[], admins: readonly string[]): string[] {
  return named.length > 0 ? [...named] : [...admins];
}

/**
 * Whether someone may approve an issue: one of its approvers, and not
 * whoever did the work (who moved it to Done, or has it) unless they are
 * the only approver there is, so a one-person board is never stuck.
 */
export function mayApprove(
  userId: string,
  approvers: readonly string[],
  workers: readonly (string | null | undefined)[],
): boolean {
  if (!approvers.includes(userId)) return false;
  if (!workers.includes(userId)) return true;
  return approvers.length === 1;
}

/**
 * What switching approval on or off, or choosing who approves, needs: an
 * admin's permission, held by a person. A member may change a board's other
 * rules, but not the check on their own work.
 */
export const APPROVAL_SETTING_PERMISSION: Permission = 'workspace:update';

/** Whether someone may change a board's approval setting. */
export function setsApproval(role: Role, kind: string): boolean {
  return kind === 'human' && can(role, APPROVAL_SETTING_PERMISSION);
}
