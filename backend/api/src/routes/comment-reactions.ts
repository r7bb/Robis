import {
  commentReactions,
  comments,
  type Database,
  issueVisibleTo,
  publishEvent,
} from '@robis/database';
import { contracts, isUuid, MESSAGE_REACTIONS } from '@robis/shared';
import { and, count, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import type { ReactionSummary } from './chat-reads.ts';

/** Reactions a person may add or take off comments in a minute, as in chat. */
const REACTIONS_PER_MINUTE = 60;

/** Each comment's reactions with anyone on them, in the fixed order, `mine` for this person. */
export async function commentReactionsFor(
  db: Database,
  commentIds: readonly string[],
  me: string,
): Promise<Map<string, ReactionSummary[]>> {
  const result = new Map<string, ReactionSummary[]>(commentIds.map((id) => [id, []]));
  if (commentIds.length === 0) return result;
  const rows = await db
    .select({
      commentId: commentReactions.commentId,
      reaction: commentReactions.reaction,
      count: count(),
      mine: sql<boolean>`bool_or(${commentReactions.userId} = ${me})`,
    })
    .from(commentReactions)
    .where(inArray(commentReactions.commentId, [...commentIds]))
    .groupBy(commentReactions.commentId, commentReactions.reaction);
  for (const row of rows) result.get(row.commentId)?.push({ ...row, mine: Boolean(row.mine) });
  for (const list of result.values()) {
    list.sort(
      (a, b) => MESSAGE_REACTIONS.indexOf(a.reaction) - MESSAGE_REACTIONS.indexOf(b.reaction),
    );
  }
  return result;
}

/**
 * A comment in this workspace, with its issue, on a board the viewer may
 * read; not found otherwise, never forbidden.
 */
async function commentIn(db: Database, workspaceId: string, commentId: string, viewerId: string) {
  if (!isUuid(commentId)) throw ApiError.notFound('Comment not found');
  const [row] = await db
    .select({ id: comments.id, issueId: comments.issueId })
    .from(comments)
    .where(
      and(
        eq(comments.id, commentId),
        eq(comments.workspaceId, workspaceId),
        issueVisibleTo(viewerId, comments.issueId),
      ),
    );
  if (!row) throw ApiError.notFound('Comment not found');
  return row;
}

/**
 * Quick reactions on comments, as on chat messages: whoever may comment may
 * react. A change is announced by ids only, so whoever hears it re-reads the
 * comments through the same authorised route.
 */
export async function commentReactionRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const reactLimit = rateLimit({
    name: 'comment-reactions',
    limit: REACTIONS_PER_MINUTE,
    windowMs: 60_000,
  });

  async function changed(request: FastifyRequest, comment: { id: string; issueId: string }) {
    const { workspaceId } = currentMembership(request);
    const me = currentUser(request).id;
    await publishEvent(db, {
      type: 'comment.reacted',
      workspaceId,
      issueId: comment.issueId,
      commentId: comment.id,
      actorId: me,
    });
    return { reactions: (await commentReactionsFor(db, [comment.id], me)).get(comment.id) ?? [] };
  }

  serve(
    app,
    contracts['comments.react'],
    { preHandler: [requireAuth, requireMembership(db, 'comment:create'), reactLimit] },
    async (request, { params: { commentId, reaction } }) => {
      const { workspaceId } = currentMembership(request);
      const comment = await commentIn(db, workspaceId, commentId, currentUser(request).id);
      await db
        .insert(commentReactions)
        .values({ commentId: comment.id, userId: currentUser(request).id, reaction })
        .onConflictDoNothing();
      return changed(request, comment);
    },
  );

  serve(
    app,
    contracts['comments.unreact'],
    { preHandler: [requireAuth, requireMembership(db, 'comment:create'), reactLimit] },
    async (request, { params: { commentId, reaction } }) => {
      const { workspaceId } = currentMembership(request);
      const comment = await commentIn(db, workspaceId, commentId, currentUser(request).id);
      await db
        .delete(commentReactions)
        .where(
          and(
            eq(commentReactions.commentId, comment.id),
            eq(commentReactions.userId, currentUser(request).id),
            eq(commentReactions.reaction, reaction),
          ),
        );
      return changed(request, comment);
    },
  );
}
