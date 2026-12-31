import {
  type AssignmentJob,
  type AuditActor,
  type Executor,
  enqueue,
  ISSUE_FIELDS,
  type IssueUnblockedJob,
  issues,
  memberNow,
  NOTIFY_ASSIGNMENT_JOB,
  NOTIFY_ISSUE_UNBLOCKED_JOB,
  noticeWindow,
  recordAgentChanges,
  recordAudit,
  releases,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import type { UpdateIssueInput } from '@robis/shared';
import { APPROVAL_REASON, isClosed } from '@robis/shared';
import { and, eq, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { tellApprovers, withApproval } from '../issues/approval.ts';
import { recordedValues } from '../issues/audit-values.ts';
import { closeFinishedParents, holdParent } from '../issues/close-parent.ts';
import { assertRequiredFilled, writeFieldValues } from '../issues/field-values.ts';
import { moveToTrash } from '../issues/trash-snapshot.ts';
import { heldType, typeNameOf } from '../issues/types.ts';
import { heldState, stateNameOf } from './board-states.ts';

/**
 * The writes an issue goes through, shared by the single-issue routes and
 * the bulk route (C1), so an edit or a delete is recorded the same way
 * however many issues it touches.
 */

/**
 * An assignee must already belong to the workspace. Skipping this would let a
 * caller probe for valid user ids and attach outsiders to internal work. And
 * an assignee is a person (B5): who answers for the work never passes to an
 * agent, which is recorded as the issue's delegate instead.
 */
export async function assertAssignable(db: Executor, workspaceId: string, assigneeId: string) {
  const [member] = await db
    .select({ userId: workspaceMembers.userId, kind: users.kind })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, assigneeId),
        memberNow(),
      ),
    )
    .limit(1);

  if (!member)
    throw ApiError.badRequest('Assignee is not a member of this workspace', 'bad_assignee');
  if (member.kind === 'agent') {
    throw ApiError.badRequest(
      'An agent cannot be an assignee; a person answers for the work',
      'assignee_not_person',
    );
  }
}

/** A release, held until the change commits so it cannot ship or go meanwhile. */
async function heldRelease(tx: Tx, workspaceId: string, releaseId: string) {
  const [row] = await tx
    .select({ shippedAt: releases.shippedAt })
    .from(releases)
    .where(and(eq(releases.id, releaseId), eq(releases.workspaceId, workspaceId)))
    .for('share');
  return row ?? null;
}

/**
 * Whether an issue may move from one release to another (either may be
 * none): into one of this workspace's still to ship, and never out of one
 * that shipped, whose notes say what was in it. Each is held for the rest
 * of the transaction, so shipping waits for the change, or the change for
 * the shipping.
 */
async function assertReleaseMove(
  tx: Tx,
  workspaceId: string,
  from: string | null,
  to: string | null,
) {
  if (from && (await heldRelease(tx, workspaceId, from))?.shippedAt) {
    throw ApiError.badRequest('A shipped release keeps its issues', 'release_shipped');
  }
  if (!to) return;
  const target = await heldRelease(tx, workspaceId, to);
  if (!target) {
    throw ApiError.badRequest('That release is not one of this workspace’s', 'bad_release');
  }
  if (target.shippedAt) {
    throw ApiError.badRequest(
      'That release has shipped; it takes no more issues',
      'release_shipped',
    );
  }
}

/**
 * What only a triage decision may do to an issue in the inbox: put it on the
 * board, give it to someone, plan it or close it. Its words, priority, due
 * day and labels may still be edited while it waits.
 */
const DECIDED_IN_TRIAGE = [
  'status',
  'stateId',
  'assigneeId',
  'cycleId',
  'milestoneId',
  'releaseId',
  'position',
] as const satisfies readonly (keyof UpdateIssueInput)[];

/** An edit to the issue's own columns: its board's fields' values are written apart. */
type ColumnsInput = Omit<UpdateIssueInput, 'fields'>;

function assertNotPlanningTriage(triageEnteredAt: Date | null, input: ColumnsInput) {
  if (!triageEnteredAt) return;
  if (DECIDED_IN_TRIAGE.some((field) => input[field] !== undefined)) {
    throw ApiError.conflict(
      'That issue is waiting in triage: accept or decline it first',
      'in_triage',
    );
  }
}

/** The agent acting, to record as the issue's delegate; null for a person. */
export const delegateOf = (user: { id: string; kind: string }) =>
  user.kind === 'agent' ? user.id : null;

export type IssueUpdate = {
  workspaceId: string;
  issueId: string;
  input: UpdateIssueInput;
  /** The acting agent, or null for a person, who leaves the last agent named. */
  delegateId: string | null;
  /**
   * A hand-off naming its agent as the delegate (`to`), whoever acts, or
   * letting it go (`release`): cleared only while it is still that agent,
   * so one named since is left be.
   */
  handoffDelegate?: { to: string } | { release: string };
  /** Resolved now so the trail still names the issue after it is deleted. */
  issueKey: string;
  title: string;
  /** The issue as it was, for an agent's change to be judged against later (B6). */
  previous: Record<string, unknown>;
  /** Why Robis made the change of its own (auto-close), kept on the audit event. */
  why?: Readonly<Record<string, string | number>>;
  /**
   * An approver's approval (the approve route alone): a move into Done on a
   * board that asks for approval reaches Done rather than waiting in review.
   */
  approved?: boolean;
  /**
   * A person (or their client) moving it: a move to Done is refused while
   * one of its board's required fields is empty. Robis's own moves and
   * rules are not held up by it.
   */
  checkRequired?: boolean;
};

/**
 * Tell someone they were given an issue (C3), in the transaction that gave
 * it: not when they took it themselves, and not when it was taken away.
 */
export async function queueAssignment(
  tx: Executor,
  actor: AuditActor,
  issueId: string,
  assigneeId: string | null | undefined,
) {
  if (!assigneeId || assigneeId === actor.id) return;
  const job: AssignmentJob = {
    issueId,
    assigneeId,
    // A rule is not a person to name in a notice (B9); Robis's own notices have none.
    actorId: actor.kind === 'rule' ? null : actor.id,
    eventId: `${issueId}:${assigneeId}:${noticeWindow()}`,
  };
  await enqueue(tx, NOTIFY_ASSIGNMENT_JOB, job);
}

/** Done or cancelled: no longer in the way of what it was blocking. */
function isOutOfTheWay(status: string | undefined): boolean {
  return isClosed(status);
}

/**
 * Queue the notice for issues this one was the last open blocker of. The
 * worker reads the links when it runs, so a move undone by then says nothing.
 */
export async function queueUnblocked(tx: Tx, actor: AuditActor, issueId: string) {
  const job: IssueUnblockedJob = { issueId, actorId: actor.kind === 'rule' ? null : actor.id };
  await enqueue(tx, NOTIFY_ISSUE_UNBLOCKED_JOB, job);
}

/**
 * Which of its board's own statuses an edit leaves an issue in. One named
 * must be of its own board and sets the category with it (a category given
 * as well must be the same); a change of category alone puts it in the new
 * category's own status. Returns the edit as it is to be saved, and the
 * name of the status it moves into when it moves to another.
 */
async function withState(
  tx: Tx,
  workspaceId: string,
  current: { projectId: string; status: string; stateId: string | null },
  input: ColumnsInput,
): Promise<{ input: ColumnsInput; moved: { to: string | null } | null }> {
  const { stateId } = input;
  if (stateId === undefined) {
    const leaves =
      input.status !== undefined && input.status !== current.status && current.stateId !== null;
    return leaves
      ? { input: { ...input, stateId: null }, moved: { to: null } }
      : { input, moved: null };
  }
  if (stateId === null) {
    return { input, moved: current.stateId === null ? null : { to: null } };
  }
  const state = await heldState(tx, workspaceId, current.projectId, stateId);
  if (input.status !== undefined && input.status !== state.category) {
    throw ApiError.badRequest(
      'That status is inside another of the five than the one given',
      'state_category',
    );
  }
  return {
    input: { ...input, stateId: state.id, status: state.category },
    moved: state.id === current.stateId ? null : { to: state.name },
  };
}

/**
 * Into another of its board's own statuses: by name, as it was then, with
 * the category it is in when that is all that changed. Nothing otherwise.
 */
async function stateMoveFacts(
  tx: Tx,
  workspaceId: string,
  current: { status: string; stateId: string | null },
  moved: { to: string | null } | null,
  statusChanged: boolean,
) {
  if (!moved) return {};
  return {
    state: moved.to,
    fromState: await stateNameOf(tx, workspaceId, current.stateId),
    ...(statusChanged ? {} : { category: current.status }),
  };
}

/**
 * A change of type, checked (one in use that the board takes; none is
 * always allowed), and named on the change's record as it was then, with
 * the one it had. Nothing for an edit that leaves the type alone.
 */
async function typeChangeFacts(
  tx: Tx,
  workspaceId: string,
  current: { projectId: string; typeId: string | null },
  typeId: string | null | undefined,
) {
  if (typeId === undefined || typeId === current.typeId) return {};
  const type = typeId ? await heldType(tx, workspaceId, current.projectId, typeId) : null;
  return { type: type?.name ?? null, fromType: await typeNameOf(tx, workspaceId, current.typeId) };
}

/**
 * Apply an edit and record it, in the caller's transaction.
 *
 * The status being moved *from* is read again here, under a row lock: a copy
 * loaded before the transaction would let two people moving the same issue
 * at once both record leaving the same column. A status move keeps its own
 * event type, because it is what the activity feed narrates ("moved WEB-4 to
 * done"); any other edit is `issue.updated` with the names of the fields
 * touched. Either records the new values of the enumerated fields touched
 * (R1, `audit-values.ts`), the person given it beside the event rather than
 * in it, but never a description's text, which the trail has no reason to
 * copy.
 */
/** The delegate a hand-off sets, or clears while it is still its agent. */
function handoffDelegateChange(change: IssueUpdate['handoffDelegate']) {
  if (!change) return {};
  if ('to' in change) return { delegateId: change.to };
  return {
    delegateId: sql<
      string | null
    >`case when ${issues.delegateId} = ${change.release} then null else ${issues.delegateId} end`,
  };
}

/**
 * The fields an edit touched, for the values it records: the delegate too
 * when an agent acted or a hand-off named one.
 */
function touchedBy(update: IssueUpdate, input: ColumnsInput): string[] {
  const delegated = Boolean(update.delegateId || update.handoffDelegate);
  return [...Object.keys(input), ...(delegated ? ['delegateId'] : [])];
}

export async function applyIssueUpdate(tx: Tx, actor: AuditActor, update: IssueUpdate) {
  const { workspaceId, issueId } = update;
  const [current] = await tx
    .select({
      projectId: issues.projectId,
      stateId: issues.stateId,
      status: issues.status,
      assigneeId: issues.assigneeId,
      releaseId: issues.releaseId,
      triageEnteredAt: issues.triageEnteredAt,
      parentId: issues.parentId,
      approvalAskedAt: issues.approvalAskedAt,
      typeId: issues.typeId,
    })
    .from(issues)
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)))
    .for('update');

  if (!current) throw ApiError.notFound('Issue not found');
  const { fields: fieldChanges, ...asked } = update.input;
  assertNotPlanningTriage(current.triageEnteredAt, asked);
  const stated = await withState(tx, workspaceId, current, asked);
  // On a board that asks for approval, Done waits in review for an approver.
  const approval = await withApproval(
    tx,
    actor,
    workspaceId,
    current,
    stated.input,
    update.approved ?? false,
  );
  const { input } = approval;
  // Held in review, it leaves any status of the board's own for review's own.
  const moved = approval.held ? (current.stateId ? { to: null } : null) : stated.moved;
  // Finishing a sub-issue may close its parent: hold the parent now, before
  // the audit lock below, in the same order as a change made to the parent.
  if (current.parentId && input.status && !isClosed(current.status) && isClosed(input.status)) {
    await holdParent(tx, workspaceId, current.parentId);
  }
  if (input.releaseId !== undefined && input.releaseId !== current.releaseId) {
    await assertReleaseMove(tx, workspaceId, current.releaseId, input.releaseId);
  }
  const statusChanged = input.status !== undefined && input.status !== current.status;
  const typed = await typeChangeFacts(tx, workspaceId, current, input.typeId);

  const [row] = await tx
    .update(issues)
    .set({
      ...input,
      ...approval.marks,
      ...(update.delegateId ? { delegateId: update.delegateId } : {}),
      ...handoffDelegateChange(update.handoffDelegate),
      updatedAt: new Date(),
    })
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)))
    .returning();

  if (!row) throw ApiError.notFound('Issue not found');
  // An edit of its fields' values alone is recorded field by field below.
  if (Object.keys(input).length > 0) {
    const recorded = recordedValues(row, touchedBy(update, input));
    await recordAudit(tx, actor, {
      workspaceId,
      entityType: 'issue',
      entityId: issueId,
      eventType: statusChanged ? 'issue.status_changed' : 'issue.updated',
      payload: {
        key: update.issueKey,
        title: update.title,
        fields: Object.keys(input),
        ...(statusChanged ? { from: current.status, to: input.status } : {}),
        ...(await stateMoveFacts(tx, workspaceId, current, moved, statusChanged)),
        ...typed,
        ...(approval.held ? { reason: APPROVAL_REASON } : {}),
        ...(update.approved ? { approved: true } : {}),
        ...update.why,
        ...recorded.payload,
      },
      ...recorded.beside,
    });
  }

  const at = { workspaceId, projectId: current.projectId, issueId };
  await writeFieldValues(
    tx,
    actor,
    { ...at, issueKey: update.issueKey, title: update.title },
    fieldChanges,
  );
  // Asked for Done (held for approval or not), its required fields must be filled.
  if (update.checkRequired && stated.input.status === 'DONE' && current.status !== 'DONE') {
    await assertRequiredFilled(tx, at);
  }
  if (approval.asked && approval.marks.approvalAskedAt) {
    await tellApprovers(tx, actor, {
      workspaceId,
      projectId: current.projectId,
      issueId,
      issueKey: update.issueKey,
      title: update.title,
      askedAt: approval.marks.approvalAskedAt,
    });
  }
  if (input.assigneeId !== current.assigneeId) {
    await queueAssignment(tx, actor, issueId, input.assigneeId);
  }
  if (statusChanged && isOutOfTheWay(input.status)) {
    await queueUnblocked(tx, actor, issueId);
  }
  // Finished from open: its parent may close too, where its board says so.
  if (statusChanged && !isClosed(current.status) && isClosed(input.status)) {
    await closeFinishedParents(tx, actor, { workspaceId, issueId });
  }

  // What an agent changed, with the value before, so a person's later undo
  // can be told from an edit (B6).
  if (update.delegateId) {
    await recordAgentChanges(
      tx,
      ISSUE_FIELDS.filter((field) => input[field] !== undefined).map((field) => ({
        workspaceId,
        agentId: update.delegateId!,
        entityType: 'issue' as const,
        entityId: issueId,
        field,
        before: update.previous[field] ?? null,
        after: input[field] ?? null,
      })),
    );
  }
  return row;
}

/**
 * Delete an issue and record it, in the caller's transaction. It goes to
 * the Trash first, with everything the cascade takes, its files kept in
 * storage until it is gone for good (trash.ts). False when there was
 * nothing to delete (a concurrent delete got there).
 */
export async function deleteIssueRow(
  tx: Tx,
  actor: AuditActor,
  {
    workspaceId,
    issueId,
    key,
    title,
  }: { workspaceId: string; issueId: string; key: string; title: string },
): Promise<boolean> {
  if (!(await moveToTrash(tx, actor, { workspaceId, issueId, key, title }))) return false;
  const deleted = await tx
    .delete(issues)
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)))
    .returning({ id: issues.id, projectId: issues.projectId });
  if (deleted.length === 0) return false;
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'issue',
    entityId: issueId,
    eventType: 'issue.deleted',
    // Its board, so the entry still finds it once the issue is purged.
    payload: { key, title, projectId: deleted[0]!.projectId },
  });
  return true;
}
