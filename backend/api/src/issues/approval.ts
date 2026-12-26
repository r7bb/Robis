import {
  type AuditActor,
  type Executor,
  notify,
  projects,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  AWAITING_STATUS,
  approversOf,
  asksApproval,
  type IssueStatus,
  type UpdateIssueInput,
} from '@robis/shared';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { ableApprover } from '../workflows/approvers.ts';

/**
 * Approval before done, inside every issue change (`applyIssueUpdate`): on
 * a board that asks for it, a move into Done becomes a move into In review,
 * marked as waiting, and the board's approvers are told. Whatever made the
 * move (a drag, the API, a bulk change, a rule, an agent, a change made
 * offline) goes through here, so none of them skips it. Only the approve
 * route passes `approved`, which lets the move reach Done.
 */

/** Who a board's work waits for, by name: those it names still here, or its admins. */
export async function approversFor(
  db: Executor,
  workspaceId: string,
  projectId: string,
): Promise<{ id: string; name: string }[]> {
  const [board] = await db
    .select({ approverIds: projects.approverIds })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)));
  const named = await Promise.all(
    (board?.approverIds ?? []).map((id) => ableApprover(db, workspaceId, id)),
  );
  const able = named.filter((person) => person !== null);
  const admins = await db
    .select({ id: users.id, name: users.name })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.role, ['OWNER', 'ADMIN']),
        eq(users.kind, 'human'),
        isNull(users.deletedAt),
      ),
    )
    .orderBy(asc(users.name), asc(users.id));
  const ids = approversOf(
    able.map((person) => person.id),
    admins.map((person) => person.id),
  );
  const byId = new Map([...admins, ...able].map((person) => [person.id, person]));
  return ids.map((id) => byId.get(id)!);
}

/** Who asks, to keep on the issue: a person or an agent; a rule or Robis itself is nobody. */
export const askerOf = (actor: AuditActor) =>
  actor.kind === 'human' || actor.kind === 'agent' ? actor.id : null;

type Current = {
  projectId: string;
  status: IssueStatus;
  approvalAskedAt: Date | null;
};

/** The marks a change sets or clears on the issue, beside its input. */
type Marks = { approvalAskedAt?: Date | null; approvalAskedBy?: string | null };

/**
 * A change as it is to be saved, once the board's approval is weighed: a
 * move into Done on a board that asks for approval goes to In review
 * instead (`held`, and `asked` when it starts to wait), or stays there
 * unchanged when it already waits (`held` alone); a
 * move out of In review clears the marks. `approved` is the approve
 * route's own move, which reaches Done.
 */
export async function withApproval(
  tx: Tx,
  actor: AuditActor,
  workspaceId: string,
  current: Current,
  input: UpdateIssueInput,
  approved: boolean,
): Promise<{ input: UpdateIssueInput; marks: Marks; held: boolean; asked: boolean }> {
  const into = input.status;
  const clear: Marks = current.approvalAskedAt
    ? { approvalAskedAt: null, approvalAskedBy: null }
    : {};
  if (!approved && into === 'DONE' && current.status !== 'DONE') {
    const [board] = await tx
      .select({ requireApproval: projects.requireApproval })
      .from(projects)
      .where(and(eq(projects.id, current.projectId), eq(projects.workspaceId, workspaceId)));
    if (asksApproval(board?.requireApproval ?? false, current.status, into)) {
      const held = { ...input, status: AWAITING_STATUS, stateId: null };
      // Already waiting: moved to Done again, it waits on as it was, told once.
      if (current.approvalAskedAt && current.status === AWAITING_STATUS) {
        return { input: held, marks: {}, held: true, asked: false };
      }
      return {
        input: held,
        marks: { approvalAskedAt: new Date(), approvalAskedBy: askerOf(actor) },
        held: true,
        asked: true,
      };
    }
  }
  const leaves = into !== undefined && into !== AWAITING_STATUS;
  return { input, marks: leaves ? clear : {}, held: false, asked: false };
}

/**
 * Tell the board's approvers that work waits for them, in the change's own
 * transaction: everyone but whoever moved it (unless they are the only one,
 * who has nobody else to wait for and knows already).
 */
export async function tellApprovers(
  tx: Tx,
  actor: AuditActor,
  issue: {
    workspaceId: string;
    projectId: string;
    issueId: string;
    issueKey: string;
    title: string;
    askedAt: Date;
  },
) {
  const asker = askerOf(actor);
  const approvers = await approversFor(tx, issue.workspaceId, issue.projectId);
  const told = approvers.filter((person) => person.id !== asker);
  if (told.length === 0) return;
  await notify(
    tx,
    told.map((person) => ({
      userId: person.id,
      workspaceId: issue.workspaceId,
      actorId: actor.kind === 'human' || actor.kind === 'agent' ? actor.id : null,
      kind: 'approval_asked',
      entityType: 'issue',
      entityId: issue.issueId,
      // Once per ask: sent back and moved to Done again, it is asked anew.
      dedupeKey: `approval_asked:${issue.issueId}:${issue.askedAt.getTime()}`,
      payload: {
        issueId: issue.issueId,
        issueKey: issue.issueKey,
        issueTitle: issue.title,
        projectId: issue.projectId,
      },
    })),
  );
}
