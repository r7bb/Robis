import { type Database, savedReplies } from '@robis/database';
import { contracts, isUuid, SAVED_REPLIES_MAX } from '@robis/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { currentUser, requireAuth } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** Changes a minute: someone tidying their replies, not a script. */
const CHANGES_PER_MINUTE = 30;

const notFound = () => ApiError.notFound('Saved reply not found');

const wire = (row: typeof savedReplies.$inferSelect) => ({
  id: row.id,
  title: row.title,
  body: row.body,
});

/**
 * Saved replies: a person's own words to use again, in any workspace.
 * Nobody else reads them; at most `SAVED_REPLIES_MAX`, counted under a
 * lock on the person so two at once cannot pass it.
 */
export async function savedReplyRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'saved-replies', limit: CHANGES_PER_MINUTE, windowMs: 60_000 });

  /** The caller's reply with this id, or a 404 for anyone else's or none. */
  const mine = (userId: string, replyId: string) =>
    and(eq(savedReplies.id, replyId), eq(savedReplies.userId, userId));

  serve(app, contracts['savedReplies.list'], { preHandler: [requireAuth] }, async (request) => {
    const rows = await db
      .select()
      .from(savedReplies)
      .where(eq(savedReplies.userId, currentUser(request).id))
      .orderBy(asc(savedReplies.title))
      .limit(SAVED_REPLIES_MAX);
    return { replies: rows.map(wire) };
  });

  serve(
    app,
    contracts['savedReplies.create'],
    { preHandler: [requireAuth, limited] },
    async (request, { body }) => {
      const userId = currentUser(request).id;
      const row = await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`saved-replies:${userId}`}))`);
        const [{ count } = { count: 0 }] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(savedReplies)
          .where(eq(savedReplies.userId, userId));
        if (count >= SAVED_REPLIES_MAX) {
          throw ApiError.badRequest(
            `You can keep ${SAVED_REPLIES_MAX} saved replies; remove one first`,
            'saved_replies_full',
          );
        }
        const [made] = await tx
          .insert(savedReplies)
          .values({ userId, title: body.title, body: body.body })
          .returning();
        return made!;
      });
      return { reply: wire(row) };
    },
  );

  serve(
    app,
    contracts['savedReplies.update'],
    { preHandler: [requireAuth, limited] },
    async (request, { params: { replyId }, body }) => {
      if (!isUuid(replyId)) throw notFound();
      const [row] = await db
        .update(savedReplies)
        .set({ ...body, updatedAt: new Date() })
        .where(mine(currentUser(request).id, replyId))
        .returning();
      if (!row) throw notFound();
      return { reply: wire(row) };
    },
  );

  serve(
    app,
    contracts['savedReplies.delete'],
    { preHandler: [requireAuth, limited] },
    async (request, { params: { replyId } }) => {
      if (!isUuid(replyId)) throw notFound();
      const gone = await db
        .delete(savedReplies)
        .where(mine(currentUser(request).id, replyId))
        .returning({ id: savedReplies.id });
      if (gone.length === 0) throw notFound();
      return undefined;
    },
  );
}
