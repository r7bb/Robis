import {
  channels,
  type Database,
  decodeCursor,
  encodeCursor,
  messages,
  publishEvent,
  queueMessageImagePurge,
  recordAudit,
  roomPolls,
  users,
} from '@robis/database';
import { can, contracts, isUuid } from '@robis/shared';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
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
import { pollsFor } from '../polls/wire.ts';
import { asksOn } from './asks.ts';
import { reactionsFor, savedAmong } from './chat-reads.ts';
import { tellMentioned } from './message-mentions.ts';
import { answeredIn, quoteOf, replyQuotes } from './message-replies.ts';

/**
 * Workspace chat.
 *
 * Shaped like the issue-comment routes on purpose: same tenancy check, same
 * 404-not-403 for anything outside the caller's workspace, same split between
 * deleting your own words and moderating someone else's. Chat is a second
 * place to talk, not a second security model.
 */

/**
 * Resolve a channel inside the caller's workspace, or 404.
 *
 * The workspace predicate is not redundant with the id lookup: without it a
 * member of workspace A who guesses a channel id in workspace B would read
 * B's conversation. Not found rather than forbidden, so the reply does not
 * confirm the channel exists.
 */
export async function loadChannel(db: Database, workspaceId: string, channelId: string) {
  if (!isUuid(channelId)) throw ApiError.notFound('Channel not found');

  const [channel] = await db
    .select({ id: channels.id, name: channels.name, topic: channels.topic })
    .from(channels)
    .where(and(eq(channels.id, channelId), eq(channels.workspaceId, workspaceId)))
    .limit(1);

  if (!channel) throw ApiError.notFound('Channel not found');
  return channel;
}

/** A message's picture as the API shows it: a members-only route, never a storage key. */
function imageOf(
  workspaceId: string,
  messageId: string,
  key: string | null,
  width: number | null,
  height: number | null,
) {
  if (!key || width === null || height === null) return null;
  return { url: `/workspaces/${workspaceId}/messages/${messageId}/image`, width, height };
}

/** A stored message as the API shows it, without its storage columns. */
export function messageWire(row: typeof messages.$inferSelect) {
  return {
    id: row.id,
    channelId: row.channelId,
    body: row.body,
    createdAt: row.createdAt,
    editedAt: row.editedAt,
    pinnedAt: row.pinnedAt,
    authorId: row.authorId,
    image: imageOf(row.workspaceId, row.id, row.imageKey, row.imageWidth, row.imageHeight),
  };
}

export async function channelRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['channels.list'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);

      const rows = await db
        .select({
          id: channels.id,
          name: channels.name,
          topic: channels.topic,
          createdAt: channels.createdAt,
        })
        .from(channels)
        .where(eq(channels.workspaceId, workspaceId))
        .orderBy(asc(channels.name));

      return { channels: rows };
    },
  );

  serve(
    app,
    contracts['channels.create'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:create')] },
    async (request, { body: input }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);

      /*
       * The unique index decides, not a prior SELECT.
       *
       * Two people creating `#standup` at once would both see "available" and
       * both insert. Letting the constraint reject one and translating that
       * into a 409 is the only version without a race.
       */
      const created = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(channels)
          .values({
            workspaceId,
            name: input.name,
            topic: input.topic ?? null,
            createdById: user.id,
          })
          .onConflictDoNothing({ target: [channels.workspaceId, channels.name] })
          .returning();

        if (!row) {
          throw ApiError.conflict(`There is already a #${input.name} channel`, 'channel_exists');
        }

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'channel',
          entityId: row.id,
          eventType: 'channel.created',
          payload: { name: row.name },
        });

        return row;
      });

      await publishEvent(db, {
        type: 'channel.created',
        workspaceId,
        channelId: created.id,
        actorId: user.id,
      });

      return { channel: created };
    },
  );

  serve(
    app,
    contracts['channels.update'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:update')] },
    async (request, { params: { channelId }, body: input }) => {
      const { workspaceId } = currentMembership(request);

      const before = await loadChannel(db, workspaceId, channelId);

      const updated = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(channels)
          .set({ ...input, updatedAt: new Date() })
          .where(and(eq(channels.id, channelId), eq(channels.workspaceId, workspaceId)))
          .returning();

        if (!row) throw ApiError.notFound('Channel not found');

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'channel',
          entityId: channelId,
          eventType: 'channel.updated',
          payload: { from: before.name, name: row.name, fields: Object.keys(input) },
        });

        return row;
      });

      return { channel: updated };
    },
  );

  serve(
    app,
    contracts['channels.delete'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:delete')] },
    async (request, { params: { channelId } }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);

      const channel = await loadChannel(db, workspaceId, channelId);

      // Messages go with it, by the foreign key's cascade. That is the
      // intent: a deleted channel leaving orphaned transcripts behind would
      // be worse than losing them, because nothing would ever show them again
      // and nobody would know they were still stored.
      await db.transaction(async (tx) => {
        // Its pictures' files too (B2), read before the cascade takes the rows.
        await queueMessageImagePurge(tx, eq(messages.channelId, channelId));
        const deleted = await tx
          .delete(channels)
          .where(and(eq(channels.id, channelId), eq(channels.workspaceId, workspaceId)))
          .returning({ id: channels.id });

        if (deleted.length === 0) throw ApiError.notFound('Channel not found');

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'channel',
          entityId: channelId,
          eventType: 'channel.deleted',
          payload: { name: channel.name },
        });
      });

      await publishEvent(db, {
        type: 'channel.deleted',
        workspaceId,
        channelId,
        actorId: user.id,
      });

      return undefined;
    },
  );

  /**
   * A page of history, newest first.
   *
   * Newest-first because that is what a chat window opens on, and paging
   * backwards from there is how people read upward. The client reverses each
   * page for display; the alternative -- oldest-first with an offset to the
   * end -- cannot answer "the latest 50" without counting the whole channel.
   */
  serve(
    app,
    contracts['messages.list'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read')] },
    async (request, { params: { channelId }, query }) => {
      const { workspaceId } = currentMembership(request);

      await loadChannel(db, workspaceId, channelId);

      const filters = [eq(messages.channelId, channelId), eq(messages.workspaceId, workspaceId)];

      const cursorId = decodeCursor(query.cursor);
      if (cursorId) {
        // Sort key read back from the row, not carried in the cursor -- see
        // the note in backend/database/src/pagination.ts.
        filters.push(
          sql`(${messages.createdAt}, ${messages.id}) < (
            select created_at, id from messages where id = ${cursorId}::uuid
          )`,
        );
      }

      const rows = await db
        .select({
          id: messages.id,
          channelId: messages.channelId,
          body: messages.body,
          createdAt: messages.createdAt,
          editedAt: messages.editedAt,
          pinnedAt: messages.pinnedAt,
          authorId: messages.authorId,
          authorName: users.name,
          imageKey: messages.imageKey,
          imageWidth: messages.imageWidth,
          imageHeight: messages.imageHeight,
          replyToId: messages.replyToId,
        })
        .from(messages)
        .innerJoin(users, eq(users.id, messages.authorId))
        .where(and(...filters))
        .orderBy(desc(messages.createdAt), desc(messages.id))
        .limit(query.limit);

      const last = rows.at(-1);
      const ids = rows.map((row) => row.id);
      const me = currentUser(request).id;
      const [reactions, saved, quotes, asked, polls] = await Promise.all([
        reactionsFor(db, ids, me),
        savedAmong(db, ids, me),
        replyQuotes(
          db,
          workspaceId,
          rows.map((row) => row.replyToId),
        ),
        asksOn(db, workspaceId, ids),
        pollsFor(db, ids, me),
      ]);

      return {
        messages: rows.map(({ imageKey, imageWidth, imageHeight, replyToId, ...row }) => ({
          ...row,
          image: imageOf(workspaceId, row.id, imageKey, imageWidth, imageHeight),
          reactions: reactions.get(row.id) ?? [],
          saved: saved.has(row.id),
          replyTo: quoteOf(quotes, replyToId),
          ask: asked.get(row.id) ?? null,
          poll: polls.get(row.id) ?? null,
        })),
        nextCursor: rows.length === query.limit && last ? encodeCursor(last.id) : null,
      };
    },
  );

  serve(
    app,
    contracts['messages.create'],
    { preHandler: [requireAuth, requireMembership(db, 'message:create')] },
    async (request, { params: { channelId }, body: input }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);

      const channel = await loadChannel(db, workspaceId, channelId);
      // A reply answers a message in this same room, never one elsewhere.
      const replyToId = input.replyToId
        ? await answeredIn(db, workspaceId, channelId, input.replyToId)
        : null;

      const [created] = await db
        .insert(messages)
        .values({ workspaceId, channelId, authorId: user.id, body: input.body, replyToId })
        .returning();

      // Published after the insert commits. Fanning out first would tell
      // clients to fetch a message that is not yet readable.
      await publishEvent(db, {
        type: 'message.created',
        workspaceId,
        channelId,
        messageId: created!.id,
        actorId: user.id,
      });
      await tellMentioned(
        db,
        {
          workspaceId,
          actorId: user.id,
          channelId,
          channelName: channel.name,
          messageId: created!.id,
          text: input.body,
        },
        request.log,
      );

      const quotes = await replyQuotes(db, workspaceId, [replyToId]);
      return {
        message: {
          ...messageWire(created!),
          authorName: user.name,
          replyTo: quoteOf(quotes, replyToId),
        },
      };
    },
  );

  serve(
    app,
    contracts['messages.update'],
    { preHandler: [requireAuth, requireMembership(db, 'message:create')] },
    async (request, { params: { messageId }, body: input }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      if (!isUuid(messageId)) throw ApiError.notFound('Message not found');

      const [message] = await db
        .select({ id: messages.id, authorId: messages.authorId, poll: roomPolls.messageId })
        .from(messages)
        .leftJoin(roomPolls, eq(roomPolls.messageId, messages.id))
        .where(and(eq(messages.id, messageId), eq(messages.workspaceId, workspaceId)))
        .limit(1);
      if (!message) throw ApiError.notFound('Message not found');
      // Only its author: removing a message is moderation, changing its words is not.
      if (message.authorId !== user.id) throw ApiError.forbidden();
      // A poll's question stays as people voted on it.
      if (message.poll) {
        throw ApiError.conflict('A poll’s question cannot be changed', 'poll_question_fixed');
      }

      const [updated] = await db
        .update(messages)
        .set({ body: input.body, editedAt: new Date() })
        .where(and(eq(messages.id, messageId), eq(messages.workspaceId, workspaceId)))
        .returning();
      if (!updated) throw ApiError.notFound('Message not found');

      await publishEvent(db, {
        type: 'message.updated',
        workspaceId,
        channelId: updated.channelId,
        messageId,
        actorId: user.id,
      });
      // Not a new message: only someone it newly names is told, never again whoever it named.
      const channel = await loadChannel(db, workspaceId, updated.channelId);
      await tellMentioned(
        db,
        {
          workspaceId,
          actorId: user.id,
          channelId: updated.channelId,
          channelName: channel.name,
          messageId,
          text: updated.body,
        },
        request.log,
      );

      return { message: { ...messageWire(updated), authorName: user.name } };
    },
  );

  serve(
    app,
    contracts['messages.delete'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read')] },
    async (request, { params: { messageId } }) => {
      const user = currentUser(request);
      const { workspaceId, role } = currentMembership(request);

      if (!isUuid(messageId)) throw ApiError.notFound('Message not found');

      const [message] = await db
        .select({ id: messages.id, authorId: messages.authorId, channelId: messages.channelId })
        .from(messages)
        .where(and(eq(messages.id, messageId), eq(messages.workspaceId, workspaceId)))
        .limit(1);

      if (!message) throw ApiError.notFound('Message not found');

      const isAuthor = message.authorId === user.id;
      const allowed = isAuthor ? can(role, 'message:delete_own') : can(role, 'message:delete_any');

      if (!allowed) throw ApiError.forbidden();

      /*
       * Deletes are recorded; posts are not. A message is already the record
       * of itself, and copying every one into the trail would make it a
       * second transcript. A removal is the opposite: afterwards the trail is
       * the only place that says the message existed, and who took it down.
       */
      await db.transaction(async (tx) => {
        await queueMessageImagePurge(tx, eq(messages.id, messageId));
        const deleted = await tx
          .delete(messages)
          .where(and(eq(messages.id, messageId), eq(messages.workspaceId, workspaceId)))
          .returning({ id: messages.id });

        if (deleted.length === 0) throw ApiError.notFound('Message not found');

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'message',
          entityId: messageId,
          eventType: 'message.deleted',
          payload: {
            channelId: message.channelId,
            authorId: message.authorId,
            moderated: !isAuthor,
          },
        });
      });

      await publishEvent(db, {
        type: 'message.deleted',
        workspaceId,
        channelId: message.channelId,
        messageId,
        actorId: user.id,
      });

      return undefined;
    },
  );
}
