import {
  type Database,
  documentCommentMentions,
  documentComments,
  documents,
  documentVisibleTo,
  documentWatchers,
  enqueue,
  forgetCommentNotifications,
  NOTIFY_DOCUMENT_COMMENT_JOB,
  publishEvent,
  recordAudit,
  users,
} from '@robis/database';
import { can, contracts, isUuid } from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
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

/**
 * Comments on a document: a thread at its foot, and following a document
 * to hear of them (the worker's `notify-document-comment.ts` tells people).
 *
 * The rules are an issue's comments' rules: whoever may read the document
 * reads its thread; whoever may comment on an issue may comment here, a
 * guest included; only its author changes a comment's words; its author
 * deletes it, or an admin does as moderation. Never the words in the trail.
 */

/** Comments and edits one person may write in a minute: each reads its mentions. */
const WRITES_PER_MINUTE = 30;
/** Follows one person may set or take off in a minute, as for an issue's watch. */
const FOLLOWS_PER_MINUTE = 60;

type Row = {
  id: string;
  documentId: string;
  body: string;
  createdAt: Date;
  editedAt: Date | null;
  authorId: string;
  authorName: string;
  authorKind: 'human' | 'agent';
};

/** Rows as the API shows them, each with who its `@handles` mean now. */
async function withMentions(db: Database, workspaceId: string, rows: readonly Row[]) {
  const mentions = await documentCommentMentions(
    db,
    workspaceId,
    rows.map((row) => row.body),
  );
  return rows.map((row, index) => ({ ...row, mentions: mentions[index] ?? [] }));
}

export async function documentCommentRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const writeLimit = rateLimit({
    name: 'document-comment-writes',
    limit: WRITES_PER_MINUTE,
    windowMs: 60_000,
  });
  const followLimit = rateLimit({
    name: 'document-follows',
    limit: FOLLOWS_PER_MINUTE,
    windowMs: 60_000,
  });

  /**
   * The document, in this workspace and seen by the caller, or a 404:
   * another workspace's is not found, nor someone else's draft.
   */
  async function documentIn(request: FastifyRequest, documentId: string) {
    if (!isUuid(documentId)) throw ApiError.notFound('Document not found');
    const [document] = await db
      .select({ id: documents.id, draft: documents.draft, projectId: documents.projectId })
      .from(documents)
      .where(
        and(
          eq(documents.id, documentId),
          eq(documents.workspaceId, currentMembership(request).workspaceId),
          documentVisibleTo(currentUser(request).id),
        ),
      )
      .limit(1);
    if (!document) throw ApiError.notFound('Document not found');
    return document;
  }

  /**
   * A comment on a document in this workspace the caller may read, or a
   * 404: one on a private board's document they are not on is not there.
   */
  async function commentIn(workspaceId: string, commentId: string, viewerId: string) {
    if (!isUuid(commentId)) throw ApiError.notFound('Comment not found');
    const [comment] = await db
      .select({
        id: documentComments.id,
        authorId: documentComments.authorId,
        documentId: documentComments.documentId,
        projectId: documents.projectId,
      })
      .from(documentComments)
      .innerJoin(documents, eq(documents.id, documentComments.documentId))
      .where(
        and(
          eq(documentComments.id, commentId),
          eq(documentComments.workspaceId, workspaceId),
          documentVisibleTo(viewerId),
        ),
      )
      .limit(1);
    if (!comment) throw ApiError.notFound('Comment not found');
    return comment;
  }

  async function following(userId: string, documentId: string) {
    const [row] = await db
      .select({ documentId: documentWatchers.documentId })
      .from(documentWatchers)
      .where(and(eq(documentWatchers.userId, userId), eq(documentWatchers.documentId, documentId)));
    return { following: !!row };
  }

  /** Open document pages read the thread again; ids only, as for an issue's. */
  async function announce(request: FastifyRequest, workspaceId: string, documentId: string) {
    await publishEvent(db, {
      type: 'document.commented',
      workspaceId,
      documentId,
      actorId: currentUser(request).id,
    });
  }

  serve(
    app,
    contracts['documentComments.list'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request, { params: { documentId } }) => {
      const { workspaceId } = currentMembership(request);
      const document = await documentIn(request, documentId);

      const rows = await db
        .select({
          id: documentComments.id,
          documentId: documentComments.documentId,
          body: documentComments.body,
          createdAt: documentComments.createdAt,
          editedAt: documentComments.editedAt,
          authorId: documentComments.authorId,
          authorName: users.name,
          authorKind: users.kind,
        })
        .from(documentComments)
        .innerJoin(users, eq(users.id, documentComments.authorId))
        .where(
          and(
            eq(documentComments.documentId, document.id),
            eq(documentComments.workspaceId, workspaceId),
          ),
        )
        .orderBy(asc(documentComments.createdAt), asc(documentComments.id));

      return { comments: await withMentions(db, workspaceId, rows) };
    },
  );

  serve(
    app,
    contracts['documentComments.create'],
    { preHandler: [requireAuth, requireMembership(db, 'comment:create'), writeLimit] },
    async (request, { params: { documentId }, body: input }, reply) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      // In this workspace before writing: the foreign key alone would accept
      // a document belonging to another tenant.
      const document = await documentIn(request, documentId);
      // A draft has one reader: comments are for talking with the others,
      // and a mention would tell someone of a page they cannot open.
      if (document.draft) {
        throw ApiError.conflict(
          'Publish this draft to the workspace before anyone comments on it',
          'draft_no_comments',
        );
      }

      // Through the ledger when the caller sends a key, so a retried comment
      // is posted once, as on an issue.
      return withIdempotency(db, request, reply, 201, async () => {
        // The comment and the job that tells people commit together.
        const row = await db.transaction(async (tx) => {
          const [created] = await tx
            .insert(documentComments)
            .values({ workspaceId, documentId: document.id, authorId: user.id, body: input.body })
            .returning();
          await enqueue(tx, NOTIFY_DOCUMENT_COMMENT_JOB, { commentId: created!.id });
          // Whoever comments follows from then on, to hear the replies; an
          // agent does not, as on an issue.
          if (user.kind !== 'agent') {
            await tx
              .insert(documentWatchers)
              .values({ documentId: document.id, userId: user.id, workspaceId })
              .onConflictDoNothing();
          }
          // Which document, not what was said: the trail outlives the comment.
          await recordAudit(tx, auditActor(request), {
            workspaceId,
            entityType: 'document_comment',
            entityId: created!.id,
            eventType: 'document.commented',
            payload: { documentId: document.id, projectId: document.projectId },
          });
          return created!;
        });

        await announce(request, workspaceId, document.id);
        const [comment] = await withMentions(db, workspaceId, [
          { ...row, authorName: user.name, authorKind: user.kind },
        ]);
        return shape(contracts['documentComments.create'], { comment: comment! });
      });
    },
  );

  /**
   * Changing your own comment's words. Only its author: removing a comment
   * is moderation, rewriting someone's words is not. The job runs again; it
   * tells each person once per comment, so only someone newly mentioned hears.
   */
  serve(
    app,
    contracts['documentComments.update'],
    { preHandler: [requireAuth, requireMembership(db, 'comment:create'), writeLimit] },
    async (request, { params: { commentId }, body: input }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const comment = await commentIn(workspaceId, commentId, user.id);
      if (comment.authorId !== user.id) throw ApiError.forbidden();

      const row = await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(documentComments)
          .set({ body: input.body, editedAt: new Date() })
          .where(
            and(
              eq(documentComments.id, comment.id),
              eq(documentComments.workspaceId, workspaceId),
              // Only its author's words change, checked in the write itself.
              eq(documentComments.authorId, user.id),
            ),
          )
          .returning();
        if (!updated) throw ApiError.notFound('Comment not found');
        await enqueue(tx, NOTIFY_DOCUMENT_COMMENT_JOB, { commentId: comment.id });
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document_comment',
          entityId: comment.id,
          eventType: 'document.comment_edited',
          payload: { documentId: comment.documentId, projectId: comment.projectId },
        });
        return updated;
      });

      await announce(request, workspaceId, comment.documentId);
      const [shown] = await withMentions(db, workspaceId, [
        { ...row, authorName: user.name, authorKind: user.kind },
      ]);
      return { comment: shown! };
    },
  );

  /**
   * Deleting your own comment and someone else's are separate permissions,
   * as on an issue: anyone may retract what they wrote, only admins remove
   * others' words.
   */
  serve(
    app,
    contracts['documentComments.delete'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request, { params: { commentId } }) => {
      const user = currentUser(request);
      const { workspaceId, role } = currentMembership(request);
      const comment = await commentIn(workspaceId, commentId, user.id);

      const isAuthor = comment.authorId === user.id;
      const allowed = isAuthor ? can(role, 'comment:delete_own') : can(role, 'comment:delete_any');
      if (!allowed) throw ApiError.forbidden();

      await db.transaction(async (tx) => {
        const deleted = await tx
          .delete(documentComments)
          .where(
            and(eq(documentComments.id, comment.id), eq(documentComments.workspaceId, workspaceId)),
          )
          .returning({ id: documentComments.id });
        // A concurrent delete got there first and recorded it.
        if (deleted.length === 0) throw ApiError.notFound('Comment not found');
        await forgetCommentNotifications(tx, workspaceId, 'document_comment', comment.id);

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document_comment',
          entityId: comment.id,
          eventType: 'document.comment_deleted',
          // Moderation is the case an administrator will come looking for.
          payload: {
            documentId: comment.documentId,
            projectId: comment.projectId,
            authorId: comment.authorId,
            moderated: !isAuthor,
          },
        });
      });

      await announce(request, workspaceId, comment.documentId);
      return undefined;
    },
  );

  serve(
    app,
    contracts['documents.following'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request, { params: { documentId } }) => {
      const document = await documentIn(request, documentId);
      return following(currentUser(request).id, document.id);
    },
  );

  serve(
    app,
    contracts['documents.follow'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read'), followLimit] },
    async (request, { params: { documentId } }) => {
      const { workspaceId } = currentMembership(request);
      const userId = currentUser(request).id;
      const document = await documentIn(request, documentId);
      await db
        .insert(documentWatchers)
        .values({ documentId: document.id, userId, workspaceId })
        .onConflictDoNothing();
      return following(userId, document.id);
    },
  );

  serve(
    app,
    contracts['documents.unfollow'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read'), followLimit] },
    async (request, { params: { documentId } }) => {
      const userId = currentUser(request).id;
      const document = await documentIn(request, documentId);
      await db
        .delete(documentWatchers)
        .where(
          and(eq(documentWatchers.userId, userId), eq(documentWatchers.documentId, document.id)),
        );
      return following(userId, document.id);
    },
  );
}
