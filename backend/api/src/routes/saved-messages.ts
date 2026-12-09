import { channels, type Database, messages, savedMessages, users } from '@robis/database';
import { contracts, isUuid, SAVED_MESSAGES_MAX } from '@robis/shared';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { messageWire } from './channels.ts';
import { quoteOf, replyQuotes } from './message-replies.ts';

/** Saves and unsaves a minute: someone reading, not a script. */
const SAVES_PER_MINUTE = 60;

const notFound = () => ApiError.notFound('Message not found');

/**
 * Saved messages: a person's own list of chat messages to come back to,
 * as Slack's "Saved". Anyone who can read the rooms may save; nobody sees
 * another's list. At most `SAVED_MESSAGES_MAX` each in a workspace,
 * counted under a lock on the person.
 */
export async function savedMessageRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'saved-messages', limit: SAVES_PER_MINUTE, windowMs: 60_000 });

  /** The message, if it is in this workspace. */
  async function messageHere(workspaceId: string, messageId: string) {
    if (!isUuid(messageId)) throw notFound();
    const [row] = await db
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.id, messageId), eq(messages.workspaceId, workspaceId)))
      .limit(1);
    if (!row) throw notFound();
    return row;
  }

  serve(
    app,
    contracts['messages.save'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read'), limited] },
    async (request, { params: { messageId } }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      await messageHere(workspaceId, messageId);
      await db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${`saved:${workspaceId}:${user.id}`}))`,
        );
        const [already] = await tx
          .select({ id: savedMessages.messageId })
          .from(savedMessages)
          .where(and(eq(savedMessages.userId, user.id), eq(savedMessages.messageId, messageId)))
          .limit(1);
        if (already) return;
        const [{ count } = { count: 0 }] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(savedMessages)
          .where(
            and(eq(savedMessages.userId, user.id), eq(savedMessages.workspaceId, workspaceId)),
          );
        if (count >= SAVED_MESSAGES_MAX) {
          throw ApiError.badRequest(
            `You can keep ${SAVED_MESSAGES_MAX} saved messages here; take one off first`,
            'saved_full',
          );
        }
        await tx.insert(savedMessages).values({ userId: user.id, messageId, workspaceId });
      });
      return undefined;
    },
  );

  serve(
    app,
    contracts['messages.unsave'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read'), limited] },
    async (request, { params: { messageId } }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      if (isUuid(messageId)) {
        await db
          .delete(savedMessages)
          .where(
            and(
              eq(savedMessages.userId, user.id),
              eq(savedMessages.messageId, messageId),
              eq(savedMessages.workspaceId, workspaceId),
            ),
          );
      }
      return undefined;
    },
  );

  serve(
    app,
    contracts['savedMessages.list'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read')] },
    async (request) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const rows = await db
        .select({
          message: messages,
          authorName: users.name,
          channelName: channels.name,
          savedAt: savedMessages.createdAt,
        })
        .from(savedMessages)
        .innerJoin(messages, eq(messages.id, savedMessages.messageId))
        .innerJoin(users, eq(users.id, messages.authorId))
        .innerJoin(channels, eq(channels.id, messages.channelId))
        .where(and(eq(savedMessages.userId, user.id), eq(savedMessages.workspaceId, workspaceId)))
        .orderBy(desc(savedMessages.createdAt))
        .limit(SAVED_MESSAGES_MAX);
      const quotes = await replyQuotes(
        db,
        workspaceId,
        rows.map((row) => row.message.replyToId),
      );
      return {
        saved: rows.map(({ message, authorName, channelName, savedAt }) => ({
          ...messageWire(message),
          authorName,
          channelName,
          savedAt,
          saved: true,
          replyTo: quoteOf(quotes, message.replyToId),
        })),
      };
    },
  );
}
