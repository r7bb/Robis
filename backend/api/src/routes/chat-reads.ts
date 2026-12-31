import {
  channelMutes,
  channelReads,
  channels,
  type Database,
  memberNow,
  messageReactions,
  messages,
  publishEvent,
  savedMessages,
  workspaceMembers,
} from '@robis/database';
import {
  contracts,
  isUuid,
  MESSAGE_REACTIONS,
  type MessageReaction,
  UNREAD_SHOWN_MAX,
} from '@robis/shared';
import { and, count, desc, eq, inArray, ne, sql } from 'drizzle-orm';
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
import { loadChannel } from './channels.ts';

/** Reactions a person may add or take off in a minute. */
const REACTIONS_PER_MINUTE = 60;
/**
 * A room never opened counts what came in the last day: someone new is not
 * met with every room's whole history as unread.
 */
const NEVER_READ_WINDOW = sql`interval '1 day'`;

export type ReactionSummary = { reaction: MessageReaction; count: number; mine: boolean };

/** Of these messages, the ones this person saved. */
export async function savedAmong(
  db: Database,
  messageIds: readonly string[],
  me: string,
): Promise<Set<string>> {
  if (messageIds.length === 0) return new Set();
  const rows = await db
    .select({ messageId: savedMessages.messageId })
    .from(savedMessages)
    .where(and(eq(savedMessages.userId, me), inArray(savedMessages.messageId, [...messageIds])));
  return new Set(rows.map((row) => row.messageId));
}

/** Each message's reactions with anyone on them, in the fixed order, `mine` for this person. */
export async function reactionsFor(
  db: Database,
  messageIds: readonly string[],
  me: string,
): Promise<Map<string, ReactionSummary[]>> {
  const result = new Map<string, ReactionSummary[]>(messageIds.map((id) => [id, []]));
  if (messageIds.length === 0) return result;
  const rows = await db
    .select({
      messageId: messageReactions.messageId,
      reaction: messageReactions.reaction,
      count: count(),
      mine: sql<boolean>`bool_or(${messageReactions.userId} = ${me})`,
    })
    .from(messageReactions)
    .where(inArray(messageReactions.messageId, [...messageIds]))
    .groupBy(messageReactions.messageId, messageReactions.reaction);
  for (const row of rows) result.get(row.messageId)?.push({ ...row, mine: Boolean(row.mine) });
  for (const list of result.values()) {
    list.sort(
      (a, b) => MESSAGE_REACTIONS.indexOf(a.reaction) - MESSAGE_REACTIONS.indexOf(b.reaction),
    );
  }
  return result;
}

/**
 * How many messages others wrote in a room since this person last read it,
 * counted to one past what is shown. For a query over `channels` joined to
 * this person's `channel_reads`.
 */
export function waitingCount(me: string) {
  return sql<number>`(
    select count(*)::int from (
      select 1 from ${messages} m
       where m.channel_id = ${channels.id}
         and m.author_id <> ${me}
         and m.created_at > coalesce(${channelReads.lastReadAt}, now() - ${NEVER_READ_WINDOW})
       limit ${UNREAD_SHOWN_MAX + 1}
    ) waiting
  )`;
}

/** A message in this workspace, with its room; not found otherwise. */
async function messageIn(db: Database, workspaceId: string, messageId: string) {
  if (!isUuid(messageId)) throw ApiError.notFound('Message not found');
  const [row] = await db
    .select({ id: messages.id, channelId: messages.channelId })
    .from(messages)
    .where(and(eq(messages.id, messageId), eq(messages.workspaceId, workspaceId)));
  if (!row) throw ApiError.notFound('Message not found');
  return row;
}

/**
 * Chat that keeps your place: unread counts per room, marking a room read
 * (or unread again from a message), and quick reactions. A reaction is
 * announced by ids only, as messages are, so whoever hears it re-reads the
 * room through the same authorised route.
 */
export async function chatReadRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const reactLimit = rateLimit({
    name: 'reactions',
    limit: REACTIONS_PER_MINUTE,
    windowMs: 60_000,
  });

  serve(
    app,
    contracts['channels.unread'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const rows = await db
        .select({
          channelId: channels.id,
          lastReadAt: channelReads.lastReadAt,
          muted: sql<boolean>`${channelMutes.userId} is not null`,
          unread: waitingCount(me),
        })
        .from(channels)
        .leftJoin(
          channelReads,
          and(eq(channelReads.channelId, channels.id), eq(channelReads.userId, me)),
        )
        .leftJoin(
          channelMutes,
          and(eq(channelMutes.channelId, channels.id), eq(channelMutes.userId, me)),
        )
        .where(eq(channels.workspaceId, workspaceId));
      return {
        rooms: rows.map((row) => ({
          ...row,
          unread: Math.min(row.unread, UNREAD_SHOWN_MAX),
          muted: Boolean(row.muted),
        })),
      };
    },
  );

  serve(
    app,
    contracts['channels.markRead'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read')] },
    async (request, { params: { channelId } }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const channel = await loadChannel(db, workspaceId, channelId);
      // The database's clock, to the microsecond as messages are stamped, so a
      // message posted in the same millisecond is not left unread.
      // Never moved back: a stale tab marking read cannot make old news new.
      const [row] = await db
        .insert(channelReads)
        .values({ channelId: channel.id, userId: me, workspaceId, lastReadAt: sql`now()` })
        .onConflictDoUpdate({
          target: [channelReads.channelId, channelReads.userId],
          set: { lastReadAt: sql`greatest(${channelReads.lastReadAt}, excluded.last_read_at)` },
        })
        .returning({ lastReadAt: channelReads.lastReadAt });
      return { lastReadAt: row!.lastReadAt };
    },
  );

  // Read receipts: each other current member's place in the room. Only who
  // and when, never what else they have open; someone who left is not shown.
  serve(
    app,
    contracts['channels.readers'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read')] },
    async (request, { params: { channelId } }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const channel = await loadChannel(db, workspaceId, channelId);
      const readers = await db
        .select({ userId: channelReads.userId, lastReadAt: channelReads.lastReadAt })
        .from(channelReads)
        .innerJoin(
          workspaceMembers,
          and(
            eq(workspaceMembers.workspaceId, workspaceId),
            eq(workspaceMembers.userId, channelReads.userId),
            memberNow(),
          ),
        )
        .where(and(eq(channelReads.channelId, channel.id), ne(channelReads.userId, me)))
        .orderBy(desc(channelReads.lastReadAt));
      return { readers };
    },
  );

  serve(
    app,
    contracts['channels.mute'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read')] },
    async (request, { params: { channelId } }) => {
      const { workspaceId } = currentMembership(request);
      const channel = await loadChannel(db, workspaceId, channelId);
      await db
        .insert(channelMutes)
        .values({ channelId: channel.id, userId: currentUser(request).id, workspaceId })
        .onConflictDoNothing();
      return undefined;
    },
  );

  serve(
    app,
    contracts['channels.unmute'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read')] },
    async (request, { params: { channelId } }) => {
      const { workspaceId } = currentMembership(request);
      const channel = await loadChannel(db, workspaceId, channelId);
      await db
        .delete(channelMutes)
        .where(
          and(
            eq(channelMutes.channelId, channel.id),
            eq(channelMutes.userId, currentUser(request).id),
          ),
        );
      return undefined;
    },
  );

  serve(
    app,
    contracts['channels.markUnread'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read')] },
    async (request, { params: { channelId }, body: { messageId } }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const channel = await loadChannel(db, workspaceId, channelId);
      const message = await messageIn(db, workspaceId, messageId);
      if (message.channelId !== channel.id) throw ApiError.notFound('Message not found');
      // A millisecond before the message (to the millisecond, as the app reads
      // times), so it is the first counted; asked for, so it may move back.
      const before = sql`(select date_trunc('milliseconds', ${messages.createdAt}) - interval '1 millisecond'
                            from ${messages} where ${messages.id} = ${message.id})`;
      const [row] = await db
        .insert(channelReads)
        .values({ channelId: channel.id, userId: me, workspaceId, lastReadAt: before })
        .onConflictDoUpdate({
          target: [channelReads.channelId, channelReads.userId],
          set: { lastReadAt: sql`excluded.last_read_at` },
        })
        .returning({ lastReadAt: channelReads.lastReadAt });
      const [waiting] = await db
        .select({ unread: count() })
        .from(messages)
        .where(
          and(
            eq(messages.channelId, channel.id),
            sql`${messages.authorId} <> ${me}`,
            // The stored place, to the microsecond, not the rounded copy returned.
            sql`${messages.createdAt} > (select ${channelReads.lastReadAt} from ${channelReads}
                 where ${channelReads.channelId} = ${channel.id} and ${channelReads.userId} = ${me})`,
          ),
        );
      return {
        lastReadAt: row!.lastReadAt,
        unread: Math.min(waiting?.unread ?? 0, UNREAD_SHOWN_MAX),
      };
    },
  );

  async function changed(request: FastifyRequest, messageId: string, channelId: string) {
    const { workspaceId } = currentMembership(request);
    const me = currentUser(request).id;
    await publishEvent(db, {
      type: 'message.reacted',
      workspaceId,
      channelId,
      messageId,
      actorId: me,
    });
    return { reactions: (await reactionsFor(db, [messageId], me)).get(messageId) ?? [] };
  }

  serve(
    app,
    contracts['messages.react'],
    { preHandler: [requireAuth, requireMembership(db, 'message:create'), reactLimit] },
    async (request, { params: { messageId, reaction } }) => {
      const { workspaceId } = currentMembership(request);
      const message = await messageIn(db, workspaceId, messageId);
      await db
        .insert(messageReactions)
        .values({ messageId: message.id, userId: currentUser(request).id, reaction })
        .onConflictDoNothing();
      return changed(request, message.id, message.channelId);
    },
  );

  serve(
    app,
    contracts['messages.unreact'],
    { preHandler: [requireAuth, requireMembership(db, 'message:create'), reactLimit] },
    async (request, { params: { messageId, reaction } }) => {
      const { workspaceId } = currentMembership(request);
      const message = await messageIn(db, workspaceId, messageId);
      await db
        .delete(messageReactions)
        .where(
          and(
            eq(messageReactions.messageId, message.id),
            eq(messageReactions.userId, currentUser(request).id),
            eq(messageReactions.reaction, reaction),
          ),
        );
      return changed(request, message.id, message.channelId);
    },
  );
}
