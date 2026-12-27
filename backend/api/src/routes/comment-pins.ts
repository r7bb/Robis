import {
  comments,
  type Database,
  issues,
  issueVisibleTo,
  publishEvent,
  recordAudit,
} from '@robis/database';
import { contracts, isUuid } from '@robis/shared';
import { and, eq, isNotNull, ne } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** Pins and unpins one person may make in a minute. */
const PINS_PER_MINUTE = 30;

/**
 * Pinning one comment to the top of its issue: the answer, the decision, the
 * workaround a long thread came to. One an issue; pinning another takes the
 * place of the first. It changes the issue for everyone, so it is a
 * member's, as changing the issue is, not a guest's.
 */
export async function commentPinRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limit = rateLimit({ name: 'comment-pins', limit: PINS_PER_MINUTE, windowMs: 60_000 });

  async function commentIn(workspaceId: string, commentId: string, viewerId: string) {
    if (!isUuid(commentId)) throw ApiError.notFound('Comment not found');
    const [comment] = await db
      .select({ id: comments.id, issueId: comments.issueId, pinnedAt: comments.pinnedAt })
      .from(comments)
      .where(
        and(
          eq(comments.id, commentId),
          eq(comments.workspaceId, workspaceId),
          // On a private board they are not on: not there.
          issueVisibleTo(viewerId, comments.issueId),
        ),
      )
      .limit(1);
    if (!comment) throw ApiError.notFound('Comment not found');
    return comment;
  }

  serve(
    app,
    contracts['comments.pin'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update'), limit] },
    async (request, { params: { commentId } }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const comment = await commentIn(workspaceId, commentId, user.id);
      // Pinned already: it stays as it was, with who pinned it first.
      if (comment.pinnedAt) return { ok: true as const };

      await db.transaction(async (tx) => {
        // The issue's row is the lock: two pins at once take turns.
        await tx
          .select({ id: issues.id })
          .from(issues)
          .where(eq(issues.id, comment.issueId))
          .for('update');
        await tx
          .update(comments)
          .set({ pinnedAt: null, pinnedBy: null })
          .where(
            and(
              eq(comments.issueId, comment.issueId),
              isNotNull(comments.pinnedAt),
              ne(comments.id, commentId),
            ),
          );
        const pinned = await tx
          .update(comments)
          .set({ pinnedAt: new Date(), pinnedBy: user.id })
          .where(and(eq(comments.id, commentId), eq(comments.workspaceId, workspaceId)))
          .returning({ id: comments.id });
        // Deleted while this waited.
        if (pinned.length === 0) throw ApiError.notFound('Comment not found');
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'comment',
          entityId: commentId,
          eventType: 'comment.pinned',
          payload: { issueId: comment.issueId },
        });
      });

      await publishEvent(db, {
        type: 'comment.updated',
        workspaceId,
        issueId: comment.issueId,
        actorId: user.id,
      });
      return { ok: true as const };
    },
  );

  serve(
    app,
    contracts['comments.unpin'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update'), limit] },
    async (request, { params: { commentId } }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const comment = await commentIn(workspaceId, commentId, user.id);
      if (!comment.pinnedAt) return { ok: true as const };

      await db.transaction(async (tx) => {
        await tx
          .update(comments)
          .set({ pinnedAt: null, pinnedBy: null })
          .where(and(eq(comments.id, commentId), eq(comments.workspaceId, workspaceId)));
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'comment',
          entityId: commentId,
          eventType: 'comment.unpinned',
          payload: { issueId: comment.issueId },
        });
      });

      await publishEvent(db, {
        type: 'comment.updated',
        workspaceId,
        issueId: comment.issueId,
        actorId: user.id,
      });
      return { ok: true as const };
    },
  );
}
