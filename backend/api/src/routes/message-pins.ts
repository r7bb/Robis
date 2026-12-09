import { type Database, messages, publishEvent, users } from '@robis/database';
import { contracts, isUuid, PINS_PER_CHANNEL } from '@robis/shared';
import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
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
import { loadChannel, messageWire } from './channels.ts';
import { quoteOf, replyQuotes } from './message-replies.ts';

/** Pins and unpins a minute: someone tidying a room, not a script. */
const PINS_PER_MINUTE = 30;

const notFound = () => ApiError.notFound('Message not found');

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Refuses a pin past the room's limit, counted under a lock on the room. */
async function assertRoomForPin(tx: Tx, channelId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`message-pins:${channelId}`}))`);
  const [{ count } = { count: 0 }] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(messages)
    .where(and(eq(messages.channelId, channelId), isNotNull(messages.pinnedAt)));
  if (count >= PINS_PER_CHANNEL) {
    throw ApiError.badRequest(
      `A room holds ${PINS_PER_CHANNEL} pins; take one off first`,
      'pins_full',
    );
  }
}

/**
 * The columns to set, or null when the message is already as asked: left
 * alone, so a pin keeps when and by whom it was made.
 */
function pinChange(pinned: boolean, pinnedAt: Date | null, userId: string) {
  if (pinned === Boolean(pinnedAt)) return null;
  return pinned ? { pinnedAt: new Date(), pinnedBy: userId } : { pinnedAt: null, pinnedBy: null };
}

/**
 * Pinned messages: a room's links and decisions kept at hand, as Slack has
 * them. Members and up pin and unpin (guests chat, but do not rearrange the
 * room for everyone); every member, guests included, sees the pins. A room holds at most `PINS_PER_CHANNEL`, counted under a
 * lock on the room so two pins at once cannot pass it.
 */
export async function messagePinRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'message-pins', limit: PINS_PER_MINUTE, windowMs: 60_000 });

  /** Pin or unpin, then tell the room; the message as it now stands. */
  async function setPin(
    workspaceId: string,
    messageId: string,
    userId: string,
    userName: string,
    pinned: boolean,
  ) {
    if (!isUuid(messageId)) throw notFound();
    const updated = await db.transaction(async (tx) => {
      const [message] = await tx
        .select({ channelId: messages.channelId, pinnedAt: messages.pinnedAt })
        .from(messages)
        .where(and(eq(messages.id, messageId), eq(messages.workspaceId, workspaceId)))
        .limit(1);
      if (!message) throw notFound();
      if (pinned && !message.pinnedAt) await assertRoomForPin(tx, message.channelId);
      const change = pinChange(pinned, message.pinnedAt, userId);
      const [row] = change
        ? await tx.update(messages).set(change).where(eq(messages.id, messageId)).returning()
        : await tx.select().from(messages).where(eq(messages.id, messageId)).limit(1);
      return row;
    });
    if (!updated) throw notFound();

    await publishEvent(db, {
      type: 'message.updated',
      workspaceId,
      channelId: updated.channelId,
      messageId,
      actorId: userId,
    });
    const [author] = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, updated.authorId))
      .limit(1);
    return { message: { ...messageWire(updated), authorName: author?.name ?? userName } };
  }

  for (const [name, pinned] of [
    ['messages.pin', true],
    ['messages.unpin', false],
  ] as const) {
    serve(
      app,
      contracts[name],
      { preHandler: [requireAuth, requireMembership(db, 'message:pin'), limited] },
      async (request, { params: { messageId } }) => {
        const user = currentUser(request);
        const { workspaceId } = currentMembership(request);
        return setPin(workspaceId, messageId, user.id, user.name, pinned);
      },
    );
  }

  serve(
    app,
    contracts['channels.pins'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read')] },
    async (request, { params: { channelId } }) => {
      const { workspaceId } = currentMembership(request);
      // A room that is not here is a 404, as its messages are.
      await loadChannel(db, workspaceId, channelId);
      const author = alias(users, 'author');
      const pinner = alias(users, 'pinner');
      const rows = await db
        .select({ message: messages, authorName: author.name, pinnedByName: pinner.name })
        .from(messages)
        .innerJoin(author, eq(author.id, messages.authorId))
        .leftJoin(pinner, eq(pinner.id, messages.pinnedBy))
        .where(
          and(
            eq(messages.workspaceId, workspaceId),
            eq(messages.channelId, channelId),
            isNotNull(messages.pinnedAt),
          ),
        )
        .orderBy(desc(messages.pinnedAt))
        .limit(PINS_PER_CHANNEL);
      const quotes = await replyQuotes(
        db,
        workspaceId,
        rows.map((row) => row.message.replyToId),
      );
      return {
        pins: rows.map(({ message, authorName, pinnedByName }) => ({
          ...messageWire(message),
          pinnedAt: message.pinnedAt as Date,
          authorName,
          pinnedByName,
          replyTo: quoteOf(quotes, message.replyToId),
        })),
      };
    },
  );
}
