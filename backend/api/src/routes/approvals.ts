import {
  comments,
  type Database,
  type Executor,
  enqueue,
  issues,
  issueVisibleTo,
  issueWatchers,
  publishEvent,
  recordAudit,
  type Tx,
  users,
} from '@robis/database';
import { contracts, isAwaitingApproval, isUuid, mayApprove, SENT_BACK_STATUS } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { approversFor } from '../issues/approval.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { recordMentions } from './comments.ts';
import { applyIssueUpdate, delegateOf } from './issue-writes.ts';
import { loadProject } from './projects.ts';

/** Approvals and sendings back a minute, per person: far past anyone deciding by hand. */
const DECISIONS_PER_MINUTE = 60;

const asker = alias(users, 'approval_asker');

/**
 * The issue as approval needs it, with who moved it to Done by name; not
 * found on a private board the viewer is not on.
 */
async function issueOf(db: Executor, workspaceId: string, issueId: string, viewerId: string) {
  if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
  const [row] = await db
    .select({
      id: issues.id,
      projectId: issues.projectId,
      number: issues.number,
      title: issues.title,
      status: issues.status,
      assigneeId: issues.assigneeId,
      approvalAskedAt: issues.approvalAskedAt,
      approvalAskedBy: issues.approvalAskedBy,
      askedByName: asker.name,
    })
    .from(issues)
    .leftJoin(asker, eq(asker.id, issues.approvalAskedBy))
    .where(
      and(
        eq(issues.id, issueId),
        eq(issues.workspaceId, workspaceId),
        issueVisibleTo(viewerId, issues.id),
      ),
    );
  if (!row) throw ApiError.notFound('Issue not found');
  return row;
}

type Issue = Awaited<ReturnType<typeof issueOf>>;

/** Who may approve it and whether this person may approve it or send it back. */
async function decisionOf(db: Executor, workspaceId: string, issue: Issue, userId: string) {
  const approvers = await approversFor(db, workspaceId, issue.projectId);
  const ids = approvers.map((person) => person.id);
  const awaiting = isAwaitingApproval(issue);
  return {
    approvers,
    canApprove: awaiting && mayApprove(userId, ids, [issue.approvalAskedBy, issue.assigneeId]),
    canSendBack: awaiting && ids.includes(userId),
  };
}

/** The answer every approval route gives: where the issue stands now, for the asker. */
async function approvalOf(db: Executor, workspaceId: string, issueId: string, userId: string) {
  const issue = await issueOf(db, workspaceId, issueId, userId);
  const awaiting = isAwaitingApproval(issue);
  return {
    status: issue.status,
    awaiting,
    askedAt: awaiting ? issue.approvalAskedAt : null,
    askedByName: awaiting ? issue.askedByName : null,
    ...(await decisionOf(db, workspaceId, issue, userId)),
  };
}

/**
 * The issue, held until the decision commits and read again under the
 * hold, so two approvers deciding at once do not both act: the second
 * finds it no longer waiting.
 */
async function heldWaiting(tx: Tx, workspaceId: string, issueId: string, viewerId: string) {
  if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
  await tx
    .select({ id: issues.id })
    .from(issues)
    .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)))
    .for('update');
  const issue = await issueOf(tx, workspaceId, issueId, viewerId);
  if (!isAwaitingApproval(issue)) {
    throw ApiError.conflict('That issue is not waiting for approval', 'not_awaiting');
  }
  return issue;
}

/**
 * Approval before done: approve work waiting for it (to Done), or send it
 * back with a reason (to In progress, the reason a comment). Only the
 * board's approvers decide; whoever did the work may not approve it
 * unless they are the only approver. Both go through `applyIssueUpdate`,
 * recorded in the trail like any other move.
 */
export async function approvalRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'approvals', limit: DECISIONS_PER_MINUTE, windowMs: 60_000 });

  async function told(request: FastifyRequest, projectId: string, issueId: string) {
    const { workspaceId } = currentMembership(request);
    await publishEvent(db, {
      type: 'issue.updated',
      workspaceId,
      projectId,
      issueId,
      actorId: currentUser(request).id,
    });
  }

  serve(
    app,
    contracts['approvals.get'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { issueId } }) => {
      const { workspaceId } = currentMembership(request);
      return approvalOf(db, workspaceId, issueId, currentUser(request).id);
    },
  );

  serve(
    app,
    contracts['approvals.approve'],
    { preHandler: [requireAuth, limited, requireMembership(db, 'issue:update')] },
    async (request, { params: { issueId } }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const issue = await issueOf(db, workspaceId, issueId, user.id);
      const project = await loadProject(db, workspaceId, issue.projectId, currentUser(request).id);
      const key = `${project.key}-${issue.number}`;
      await db.transaction(async (tx) => {
        const held = await heldWaiting(tx, workspaceId, issue.id, user.id);
        const { canApprove } = await decisionOf(tx, workspaceId, held, user.id);
        if (!canApprove) {
          throw new ApiError(
            403,
            'not_approver',
            'Only an approver of this board who did not do the work may approve it',
          );
        }
        await applyIssueUpdate(tx, auditActor(request), {
          workspaceId,
          issueId: issue.id,
          input: { status: 'DONE' },
          delegateId: delegateOf(user),
          issueKey: key,
          title: held.title,
          previous: held,
          approved: true,
        });
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'issue',
          entityId: issue.id,
          eventType: 'issue.approved',
          payload: { key, title: held.title },
        });
      });
      await told(request, issue.projectId, issue.id);
      return approvalOf(db, workspaceId, issue.id, user.id);
    },
  );

  serve(
    app,
    contracts['approvals.sendBack'],
    { preHandler: [requireAuth, limited, requireMembership(db, 'issue:update')] },
    async (request, { params: { issueId }, body: { reason } }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const issue = await issueOf(db, workspaceId, issueId, user.id);
      const project = await loadProject(db, workspaceId, issue.projectId, currentUser(request).id);
      const key = `${project.key}-${issue.number}`;
      await db.transaction(async (tx) => {
        const held = await heldWaiting(tx, workspaceId, issue.id, user.id);
        const { canSendBack } = await decisionOf(tx, workspaceId, held, user.id);
        if (!canSendBack) {
          throw new ApiError(
            403,
            'not_approver',
            'Only an approver of this board may send it back',
          );
        }
        // The reason, as a comment from the approver: whoever did the work
        // hears of it as of any comment, and it stays on the issue.
        const [comment] = await tx
          .insert(comments)
          .values({ workspaceId, issueId: issue.id, authorId: user.id, body: reason })
          .returning({ id: comments.id });
        await recordMentions(tx, workspaceId, comment!.id, reason);
        await enqueue(tx, 'notify.mentions', { commentId: comment!.id });
        await tx
          .insert(issueWatchers)
          .values({ userId: user.id, issueId: issue.id, workspaceId })
          .onConflictDoNothing();
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'comment',
          entityId: comment!.id,
          eventType: 'comment.created',
          payload: { issueId: issue.id },
        });
        await applyIssueUpdate(tx, auditActor(request), {
          workspaceId,
          issueId: issue.id,
          input: { status: SENT_BACK_STATUS },
          delegateId: delegateOf(user),
          issueKey: key,
          title: held.title,
          previous: held,
        });
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'issue',
          entityId: issue.id,
          eventType: 'issue.sent_back',
          payload: { key, title: held.title },
        });
      });
      await publishEvent(db, {
        type: 'comment.created',
        workspaceId,
        issueId: issue.id,
        actorId: user.id,
      });
      await told(request, issue.projectId, issue.id);
      return approvalOf(db, workspaceId, issue.id, user.id);
    },
  );
}
