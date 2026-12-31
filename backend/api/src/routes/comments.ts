import {
  type AuditActor,
  attachments,
  commentMentions,
  comments,
  type Database,
  enqueue,
  forgetCommentNotifications,
  issues,
  issueVisibleTo,
  issueWatchers,
  memberNow,
  publishEvent,
  queueAttachmentPurge,
  recordAgentChanges,
  recordAudit,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  can,
  contracts,
  isUuid,
  parseMessageMentions,
  resolveMessageMentions,
} from '@robis/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { FastifyInstance } from 'fastify';
import { serve, shape } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { withIdempotency } from '../plugins/idempotency.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { commentReactionsFor } from './comment-reactions.ts';

/** A mention as the client shows it: what was written, and who it meant. */
export type CommentMention = { handle: string; userId: string; username: string };

/**
 * Decide who a new comment's `@handles` mean, among this workspace's
 * members, and keep it beside the comment. Inside the comment's own
 * transaction, so the two can never disagree about what was said when.
 */
export async function recordMentions(
  tx: Tx,
  workspaceId: string,
  commentId: string,
  body: string,
): Promise<CommentMention[]> {
  // Only names that show: not in code, a fence, an address or a link's words.
  const handles = parseMessageMentions(body);
  if (handles.length === 0) return [];

  // Only the members a handle could mean, not the whole member list.
  const members = await tx
    .select({ id: users.id, username: users.username })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        memberNow(),
        inArray(users.username, handles),
      ),
    );

  const mentioned = resolveMessageMentions(body, members);
  if (mentioned.length === 0) return [];

  await tx
    .insert(commentMentions)
    .values(mentioned.map((member) => ({ commentId, userId: member.id, handle: member.username })));
  return mentioned.map((member) => ({
    handle: member.username,
    userId: member.id,
    username: member.username,
  }));
}

/**
 * Each comment's mentions, with the person's username as it is today. A
 * person who has since left the workspace keeps the handle as written:
 * their name now is no business of the people still here.
 */
async function mentionsFor(db: Database, workspaceId: string, commentIds: string[]) {
  const byComment = new Map<string, CommentMention[]>();
  if (commentIds.length === 0) return byComment;

  const rows = await db
    .select({
      commentId: commentMentions.commentId,
      handle: commentMentions.handle,
      userId: commentMentions.userId,
      username: sql<string>`case when ${workspaceMembers.userId} is null then ${commentMentions.handle} else ${users.username} end`,
    })
    .from(commentMentions)
    .innerJoin(users, eq(users.id, commentMentions.userId))
    .leftJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.userId, commentMentions.userId),
        eq(workspaceMembers.workspaceId, workspaceId),
        memberNow(),
      ),
    )
    .where(inArray(commentMentions.commentId, commentIds));

  for (const { commentId, ...mention } of rows) {
    byComment.set(commentId, [...(byComment.get(commentId) ?? []), mention]);
  }
  return byComment;
}

/**
 * A new comment on an issue, in the caller's transaction: its mentions, the
 * notification job, the author watching (a person only), an agent's change
 * recorded to judge later (B6), and the trail. The issue must already be
 * known to be in this workspace.
 */
export async function insertComment(
  tx: Tx,
  actor: AuditActor,
  user: { id: string; kind: string },
  { workspaceId, issueId, body }: { workspaceId: string; issueId: string; body: string },
) {
  const [row] = await tx
    .insert(comments)
    .values({ workspaceId, issueId, authorId: user.id, body })
    .returning();

  const mentions = await recordMentions(tx, workspaceId, row!.id, body);
  // The insert and the notification job commit together: no window where
  // the comment exists but nobody is told, and no job for a comment that
  // rolled back. This is the reason the queue lives in Postgres.
  await enqueue(tx, 'notify.mentions', { commentId: row!.id });
  // Whoever comments watches from then on, to hear the replies; Watching undoes it.
  // An agent does not: its comments are its work, not a conversation it follows.
  if (user.kind !== 'agent') {
    await tx
      .insert(issueWatchers)
      .values({ userId: user.id, issueId, workspaceId })
      .onConflictDoNothing();
  }
  // An agent's comment, to see later whether people kept it (B6).
  if (user.kind === 'agent') {
    await recordAgentChanges(tx, [
      {
        workspaceId,
        agentId: user.id,
        entityType: 'comment',
        entityId: row!.id,
        field: 'created',
        before: null,
        after: null,
      },
    ]);
  }

  // Which issue, not what was said: the comment is the record of its
  // own words, and the trail outlives a deleted comment.
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'comment',
    entityId: row!.id,
    eventType: 'comment.created',
    payload: { issueId },
  });

  return { ...row!, mentions };
}

/** Whoever pinned a comment, beside its author in the same read. */
const pinner = alias(users, 'pinner');

/** Comment edits one person may make in a minute: each reads its mentions again. */
const EDITS_PER_MINUTE = 30;

export async function commentRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const editLimit = rateLimit({ name: 'comment-edits', limit: EDITS_PER_MINUTE, windowMs: 60_000 });

  serve(
    app,
    contracts['comments.list'],
    { preHandler: [requireAuth, requireMembership(db, 'comment:read')] },
    async (request, { params: { issueId } }) => {
      const { workspaceId } = currentMembership(request);

      if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');

      const rows = await db
        .select({
          id: comments.id,
          body: comments.body,
          editedAt: comments.editedAt,
          pinnedAt: comments.pinnedAt,
          pinnedByName: pinner.name,
          createdAt: comments.createdAt,
          authorId: comments.authorId,
          authorName: users.name,
          authorKind: users.kind,
        })
        .from(comments)
        .innerJoin(users, eq(users.id, comments.authorId))
        .leftJoin(pinner, eq(pinner.id, comments.pinnedBy))
        .where(
          and(
            eq(comments.issueId, issueId),
            eq(comments.workspaceId, workspaceId),
            // On a private board they are not on: none, as for an issue not there.
            issueVisibleTo(currentUser(request).id, comments.issueId),
          ),
        )
        .orderBy(asc(comments.createdAt));

      const ids = rows.map((row) => row.id);
      const [mentions, reactions] = await Promise.all([
        mentionsFor(db, workspaceId, ids),
        commentReactionsFor(db, ids, currentUser(request).id),
      ]);
      return {
        comments: rows.map((row) => ({
          ...row,
          mentions: mentions.get(row.id) ?? [],
          reactions: reactions.get(row.id) ?? [],
        })),
      };
    },
  );

  serve(
    app,
    contracts['comments.create'],
    { preHandler: [requireAuth, requireMembership(db, 'comment:create')] },
    async (request, { params: { issueId }, body: input }, reply) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);

      if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');

      // Confirm the issue is in this workspace before writing; the foreign key
      // alone would happily accept an issue belonging to another tenant.
      const [issue] = await db
        .select({ id: issues.id })
        .from(issues)
        .where(
          and(
            eq(issues.id, issueId),
            eq(issues.workspaceId, workspaceId),
            issueVisibleTo(user.id, issues.id),
          ),
        )
        .limit(1);

      if (!issue) throw ApiError.notFound('Issue not found');

      // Through the ledger when the caller sends a key, so a retried comment
      // (an agent's call that timed out, say) is posted once (B5).
      return withIdempotency(db, request, reply, 201, async () => {
        const created = await db.transaction((tx) =>
          insertComment(tx, auditActor(request), user, {
            workspaceId,
            issueId,
            body: input.body,
          }),
        );

        await publishEvent(db, {
          type: 'comment.created',
          workspaceId,
          issueId,
          actorId: user.id,
        });

        return shape(contracts['comments.create'], {
          comment: { ...created, authorName: user.name, authorKind: user.kind },
        });
      });
    },
  );

  /**
   * Changing your own comment's words. Only its author: removing a comment
   * is moderation, rewriting someone's words is not. Its mentions are read
   * again and the notification job runs again; that job tells each person
   * once per comment, so only someone newly mentioned hears of it.
   */
  serve(
    app,
    contracts['comments.update'],
    { preHandler: [requireAuth, requireMembership(db, 'comment:create'), editLimit] },
    async (request, { params: { commentId }, body: input }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      if (!isUuid(commentId)) throw ApiError.notFound('Comment not found');

      const [comment] = await db
        .select({ id: comments.id, authorId: comments.authorId, issueId: comments.issueId })
        .from(comments)
        .where(
          and(
            eq(comments.id, commentId),
            eq(comments.workspaceId, workspaceId),
            issueVisibleTo(user.id, comments.issueId),
          ),
        )
        .limit(1);
      if (!comment) throw ApiError.notFound('Comment not found');
      if (comment.authorId !== user.id) throw ApiError.forbidden();

      const updated = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(comments)
          .set({ body: input.body, editedAt: new Date() })
          .where(and(eq(comments.id, commentId), eq(comments.workspaceId, workspaceId)))
          .returning();
        if (!row) throw ApiError.notFound('Comment not found');
        await tx.delete(commentMentions).where(eq(commentMentions.commentId, commentId));
        const mentions = await recordMentions(tx, workspaceId, commentId, input.body);
        await enqueue(tx, 'notify.mentions', { commentId });
        // Which issue, not what was said, as for a new comment.
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'comment',
          entityId: commentId,
          eventType: 'comment.edited',
          payload: { issueId: comment.issueId },
        });
        return { ...row, mentions };
      });

      await publishEvent(db, {
        type: 'comment.updated',
        workspaceId,
        issueId: comment.issueId,
        actorId: user.id,
      });

      const reactions = await commentReactionsFor(db, [commentId], user.id);
      return {
        comment: {
          id: updated.id,
          body: updated.body,
          editedAt: updated.editedAt,
          pinnedAt: updated.pinnedAt,
          createdAt: updated.createdAt,
          authorId: updated.authorId,
          authorName: user.name,
          authorKind: user.kind,
          mentions: updated.mentions,
          reactions: reactions.get(commentId) ?? [],
        },
      };
    },
  );

  /**
   * Deleting your own comment and deleting someone else's are separate
   * permissions, so the check depends on the row -- guests and members can
   * retract what they wrote, only admins can moderate others.
   */
  serve(
    app,
    contracts['comments.delete'],
    { preHandler: [requireAuth, requireMembership(db, 'comment:read')] },
    async (request, { params: { commentId } }) => {
      const user = currentUser(request);
      const { workspaceId, role } = currentMembership(request);

      if (!isUuid(commentId)) throw ApiError.notFound('Comment not found');

      const [comment] = await db
        .select({ id: comments.id, authorId: comments.authorId, issueId: comments.issueId })
        .from(comments)
        .where(
          and(
            eq(comments.id, commentId),
            eq(comments.workspaceId, workspaceId),
            issueVisibleTo(user.id, comments.issueId),
          ),
        )
        .limit(1);

      if (!comment) throw ApiError.notFound('Comment not found');

      const isAuthor = comment.authorId === user.id;
      const allowed = isAuthor ? can(role, 'comment:delete_own') : can(role, 'comment:delete_any');

      if (!allowed) throw ApiError.forbidden();

      await db.transaction(async (tx) => {
        await queueAttachmentPurge(tx, eq(attachments.commentId, commentId));

        const deleted = await tx
          .delete(comments)
          .where(and(eq(comments.id, commentId), eq(comments.workspaceId, workspaceId)))
          .returning({ id: comments.id });

        // A concurrent delete got there first and recorded it.
        if (deleted.length === 0) throw ApiError.notFound('Comment not found');
        await forgetCommentNotifications(tx, workspaceId, 'comment', commentId);

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'comment',
          entityId: commentId,
          eventType: 'comment.deleted',
          // Moderation is the case an administrator will come looking for.
          payload: { issueId: comment.issueId, authorId: comment.authorId, moderated: !isAuthor },
        });
      });

      return undefined;
    },
  );
}
