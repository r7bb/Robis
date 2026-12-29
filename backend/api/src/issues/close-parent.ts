import {
  type AuditActor,
  enqueue,
  type IssueUnblockedJob,
  issues,
  NOTIFY_ISSUE_UNBLOCKED_JOB,
  projects,
  publishEvent,
  recordAudit,
  type Tx,
} from '@robis/database';
import { PARENT_CLOSE_LEVELS_MAX, shouldCloseParent } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { recordedValues } from './audit-values.ts';

/**
 * A board's "close the parent when every sub-issue is done" (Linear's team
 * setting), run in the transaction that finished a sub-issue. Every status
 * change goes through `applyIssueUpdate` (one issue, many at once, a rule, a
 * workflow, an agent, a merged pull request), and triage's decline and
 * duplicate call this too, so no path can skip it.
 *
 * The parent is read under a row lock before its sub-issues are, so two
 * sub-issues finished at once cannot each see the other still open: the
 * second waits for the first to commit, then reads both done. A sub-issue
 * reopened later leaves its parent as it is.
 */

/** Why the parent moved, kept on its audit event. */
const REASON = 'sub_issues_done';

type Closable = {
  id: string;
  projectId: string;
  key: string;
  title: string;
  status: string;
};

/**
 * Hold a parent row before the audit lock, so finishing its last sub-issue
 * takes locks in the same order as any change made to the parent itself.
 */
export async function holdParent(tx: Tx, workspaceId: string, parentId: string) {
  await tx
    .select({ id: issues.id })
    .from(issues)
    .where(and(eq(issues.id, parentId), eq(issues.workspaceId, workspaceId)))
    .for('update');
}

/** The parent of this issue, held for the change, if its board closes parents and it is open. */
async function openParentOf(tx: Tx, workspaceId: string, issueId: string) {
  const [child] = await tx
    .select({ parentId: issues.parentId })
    .from(issues)
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)));
  if (!child?.parentId) return null;

  const [parent] = await tx
    .select({
      id: issues.id,
      projectId: issues.projectId,
      projectKey: projects.key,
      number: issues.number,
      title: issues.title,
      status: issues.status,
      triageEnteredAt: issues.triageEnteredAt,
      closes: projects.closeParentWhenDone,
      requireApproval: projects.requireApproval,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(and(eq(issues.id, child.parentId), eq(issues.workspaceId, workspaceId)))
    // The parent alone: holding the board's row would queue every change to it.
    .for('update', { of: issues });
  // Off for its board, or still waiting in triage, where only a decision may close it.
  // Nor on a board that asks for approval: a person moves it, and is asked then.
  if (!parent?.closes || parent.triageEnteredAt || parent.requireApproval) return null;
  const { projectKey, number, requireApproval: _asks, ...rest } = parent;
  return { ...rest, key: `${projectKey}-${number}` } satisfies Closable;
}

/** Whether every sub-issue of this parent is finished, at least one done. */
async function finished(tx: Tx, workspaceId: string, parent: Closable) {
  const children = await tx
    .select({ status: issues.status })
    .from(issues)
    .where(and(eq(issues.parentId, parent.id), eq(issues.workspaceId, workspaceId)));
  return shouldCloseParent(
    children.map((child) => child.status),
    parent.status,
  );
}

/**
 * Move the parent to done, recorded as Robis's own change with the reason,
 * in the same request as the change that set it off. Whatever waited on the
 * parent may now be free, and open boards hear of it once the change
 * commits (a notify sent in a transaction is delivered at commit).
 */
async function close(tx: Tx, actor: AuditActor, workspaceId: string, parent: Closable) {
  await tx
    .update(issues)
    // Into done's own status: one of the board's from before is another category's.
    .set({ status: 'DONE', stateId: null, updatedAt: new Date() })
    .where(and(eq(issues.id, parent.id), eq(issues.workspaceId, workspaceId)));

  const robis: AuditActor = { id: null, kind: 'system', requestId: actor.requestId ?? null };
  await recordAudit(tx, robis, {
    workspaceId,
    entityType: 'issue',
    entityId: parent.id,
    eventType: 'issue.status_changed',
    payload: {
      key: parent.key,
      title: parent.title,
      fields: ['status'],
      from: parent.status,
      to: 'DONE',
      reason: REASON,
      // Its new values (R1), as `applyIssueUpdate` records them.
      ...recordedValues({ status: 'DONE', stateId: null }, ['status', 'stateId']).payload,
    },
  });

  const job: IssueUnblockedJob = { issueId: parent.id, actorId: null };
  await enqueue(tx, NOTIFY_ISSUE_UNBLOCKED_JOB, job);

  // An event names whoever set it off; a change Robis made of its own (a
  // merged pull request) has nobody, and publishes nothing, as before.
  if (actor.id) {
    await publishEvent(tx, {
      type: 'issue.updated',
      workspaceId,
      projectId: parent.projectId,
      issueId: parent.id,
      actorId: actor.id,
    });
  }
}

/**
 * After an issue was finished (done or cancelled, from open): close its
 * parent when its board says so and every sub-issue is finished, then that
 * parent's parent, up to `PARENT_CLOSE_LEVELS_MAX` levels. Stops at the first
 * level that stays open.
 */
export async function closeFinishedParents(
  tx: Tx,
  actor: AuditActor,
  { workspaceId, issueId }: { workspaceId: string; issueId: string },
) {
  let finishedId = issueId;
  for (let level = 0; level < PARENT_CLOSE_LEVELS_MAX; level++) {
    const parent = await openParentOf(tx, workspaceId, finishedId);
    if (!parent || !(await finished(tx, workspaceId, parent))) return;
    await close(tx, actor, workspaceId, parent);
    finishedId = parent.id;
  }
}
