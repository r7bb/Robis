import {
  type Database,
  decodeCursor,
  directConversations,
  directMessages,
  directParticipants,
  encodeCursor,
  pairKeyOf,
  recordAudit,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { contracts, isUuid } from '@robis/shared';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { auditActor, currentMembership, currentUser, requireAuth } from '../plugins/authz.ts';
import { quoteOf } from '../routes/message-replies.ts';
import { assertOpen, loadConversation, notThere, requireDirect } from './access.ts';
import { announce, readNotices, tellDirect } from './tell.ts';
import {
  conversationsWire,
  directImageOf,
  directMessageWire,
  directReplyQuotes,
  myConversations,
} from './wire.ts';

/**
 * Direct messages: start a conversation, list yours, read and write in one.
 *
 * Shaped like the chat routes on purpose (`routes/channels.ts`), with one
 * difference that is the point of them: where a room is found by its
 * workspace, a conversation is found only through the caller's own place
 * in it (`loadConversation`). Nothing here writes to the audit trail or
 * the workspace's events with anyone's words: a conversation is no one
 * else's business, the admins' included.
 */

/** Someone a new conversation may be with: a person, a member here, not the caller. */
async function assertReachable(db: Database, workspaceId: string, me: string, userId: string) {
  if (userId === me) throw ApiError.badRequest('Pick someone other than yourself', 'direct_self');
  const [row] = await db
    .select({ kind: users.kind })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)))
    .limit(1);
  // Agents take no part: they would be a way to read what is written.
  if (row?.kind !== 'human') throw notThere();
}

/**
 * The pair's open 1:1, if both are still in it; one with either gone (a
 * leave whose closing was somehow missed) is closed now rather than reused.
 */
async function openPair(db: Database, workspaceId: string, key: string) {
  const [pair] = await db
    .select({ id: directConversations.id })
    .from(directConversations)
    .where(
      and(eq(directConversations.workspaceId, workspaceId), eq(directConversations.pairKey, key)),
    )
    .limit(1);
  if (!pair) return null;
  const [current] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(directParticipants)
    .where(and(eq(directParticipants.conversationId, pair.id), isNull(directParticipants.leftAt)));
  if (current?.count === 2) return pair.id;
  await db
    .update(directConversations)
    .set({ pairKey: null, closedAt: sql`coalesce(${directConversations.closedAt}, now())` })
    .where(eq(directConversations.id, pair.id));
  return null;
}

/** Make a pair's 1:1, or find the one a racing request made first. */
async function makePair(db: Database, workspaceId: string, me: string, other: string) {
  const key = pairKeyOf(me, other);
  return db.transaction(async (tx) => {
    const [made] = await tx
      .insert(directConversations)
      .values({ workspaceId, pairKey: key, createdById: me })
      .onConflictDoNothing()
      .returning({ id: directConversations.id });
    if (!made) return null;
    await tx.insert(directParticipants).values([
      { conversationId: made.id, userId: me, workspaceId },
      { conversationId: made.id, userId: other, workspaceId },
    ]);
    return made.id;
  });
}

export async function directRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  /*
   * The owner's switch. Off hides every conversation and refuses every
   * direct route; nothing is deleted. The trail records the switch, never
   * anything said.
   */
  serve(
    app,
    contracts['workspaces.setDirectMessagesEnabled'],
    { preHandler: [requireAuth, requireDirect(db, 'direct:configure', { whenOff: true })] },
    async (request, { body: { enabled } }) => {
      const { workspaceId } = currentMembership(request);
      await db.transaction(async (tx) => {
        const [row] = await tx
          .update(workspaces)
          .set({ directMessagesEnabled: enabled, updatedAt: new Date() })
          .where(eq(workspaces.id, workspaceId))
          .returning({ id: workspaces.id });
        if (!row) throw notThere();
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'workspace',
          entityId: workspaceId,
          eventType: 'workspace.direct_messages_enabled',
          payload: { enabled },
        });
      });
      return { directMessagesEnabled: enabled };
    },
  );

  serve(
    app,
    contracts['direct.list'],
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const rows = await myConversations(db, workspaceId, me);
      return { conversations: await conversationsWire(db, rows, me) };
    },
  );

  serve(
    app,
    contracts['direct.start'],
    { preHandler: [requireAuth, requireDirect(db, 'direct:create')] },
    async (request, { body: { userIds } }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const other = userIds[0]!;
      await assertReachable(db, workspaceId, me, other);

      let id = await openPair(db, workspaceId, pairKeyOf(me, other));
      const created = id === null;
      // Two starting it at once: the unique key lets one in, the other reads it.
      id ??=
        (await makePair(db, workspaceId, me, other)) ??
        (await openPair(db, workspaceId, pairKeyOf(me, other)));
      if (!id) throw notThere();
      if (created) await announce(db, workspaceId, id);

      const [row] = await myConversations(db, workspaceId, me, id);
      if (!row) throw notThere();
      const [conversation] = await conversationsWire(db, [row], me);
      return { conversation: conversation!, created };
    },
  );

  serve(
    app,
    contracts['direct.get'],
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read')] },
    async (request, { params: { conversationId } }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      await loadConversation(db, workspaceId, me, conversationId);
      const [row] = await myConversations(db, workspaceId, me, conversationId);
      if (!row) throw notThere();
      const [conversation] = await conversationsWire(db, [row], me);
      return { conversation: conversation! };
    },
  );

  /** A page of a conversation, newest first, as a room's is. */
  serve(
    app,
    contracts['direct.messages'],
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read')] },
    async (request, { params: { conversationId }, query }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const conversation = await loadConversation(db, workspaceId, me, conversationId);

      const filters = [eq(directMessages.conversationId, conversation.id)];
      const cursorId = decodeCursor(query.cursor);
      if (cursorId && isUuid(cursorId)) {
        // Read back from a row of this same conversation, so a cursor can
        // name nothing elsewhere.
        filters.push(
          sql`(${directMessages.createdAt}, ${directMessages.id}) < (
            select created_at, id from direct_messages
            where id = ${cursorId}::uuid and conversation_id = ${conversation.id}::uuid
          )`,
        );
      }

      const rows = await db
        .select({
          id: directMessages.id,
          conversationId: directMessages.conversationId,
          body: directMessages.body,
          createdAt: directMessages.createdAt,
          editedAt: directMessages.editedAt,
          pinnedAt: directMessages.pinnedAt,
          authorId: directMessages.authorId,
          authorName: users.name,
          imageKey: directMessages.imageKey,
          imageWidth: directMessages.imageWidth,
          imageHeight: directMessages.imageHeight,
          replyToId: directMessages.replyToId,
        })
        .from(directMessages)
        .innerJoin(users, eq(users.id, directMessages.authorId))
        .where(and(...filters))
        .orderBy(desc(directMessages.createdAt), desc(directMessages.id))
        .limit(query.limit);

      const last = rows.at(-1);
      const quotes = await directReplyQuotes(
        db,
        conversation.id,
        rows.map((row) => row.replyToId),
      );
      return {
        messages: rows.map(({ imageKey, imageWidth, imageHeight, replyToId, ...row }) => ({
          ...row,
          image: directImageOf(workspaceId, row.id, imageKey, imageWidth, imageHeight),
          replyTo: quoteOf(quotes, replyToId),
        })),
        nextCursor: rows.length === query.limit && last ? encodeCursor(last.id) : null,
      };
    },
  );

  serve(
    app,
    contracts['direct.send'],
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read')] },
    async (request, { params: { conversationId }, body: input }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const conversation = await loadConversation(db, workspaceId, user.id, conversationId);
      assertOpen(conversation);
      const replyToId = input.replyToId
        ? await answeredInConversation(db, conversation.id, input.replyToId)
        : null;

      const created = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(directMessages)
          .values({
            workspaceId,
            conversationId: conversation.id,
            authorId: user.id,
            body: input.body,
            replyToId,
          })
          .returning();
        // As the database holds it, to the microsecond (see markRead).
        const writtenAt = sql`(select created_at from direct_messages where id = ${row!.id}::uuid)`;
        await tx
          .update(directConversations)
          .set({ lastMessageAt: writtenAt })
          .where(eq(directConversations.id, conversation.id));
        // Your own words are read by you.
        await tx
          .update(directParticipants)
          .set({ lastReadAt: writtenAt })
          .where(
            and(
              eq(directParticipants.conversationId, conversation.id),
              eq(directParticipants.userId, user.id),
            ),
          );
        return row!;
      });

      // After the write commits, as a room's are: nobody is told of a message
      // they could not yet read.
      await tellDirect(
        db,
        { workspaceId, conversationId: conversation.id, actorId: user.id },
        request.log,
      );

      const quotes = await directReplyQuotes(db, conversation.id, [replyToId]);
      return {
        message: {
          ...directMessageWire(created),
          authorName: user.name,
          replyTo: quoteOf(quotes, replyToId),
        },
      };
    },
  );

  serve(
    app,
    contracts['direct.markRead'],
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read')] },
    async (request, { params: { conversationId } }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const conversation = await loadConversation(db, workspaceId, me, conversationId);
      // Read in the database, to the microsecond: a time come back through
      // JavaScript is cut to the millisecond and would leave the newest unread.
      const [row] = await db
        .update(directParticipants)
        .set({
          lastReadAt: sql`greatest(${directParticipants.lastReadAt}, coalesce(
            (select max(created_at) from direct_messages where conversation_id = ${conversation.id}::uuid),
            now()
          ))`,
        })
        .where(
          and(
            eq(directParticipants.conversationId, conversation.id),
            eq(directParticipants.userId, me),
          ),
        )
        .returning({ lastReadAt: directParticipants.lastReadAt });
      if (!row?.lastReadAt) throw notThere();
      await readNotices(db, me, conversation.id);
      // Your other tabs, and nobody else's: what you read is yours.
      await announce(db, workspaceId, conversation.id, [me]);
      return { lastReadAt: row.lastReadAt };
    },
  );

  /** Muted or not: yours alone, as a room's mute is. */
  for (const [name, muted] of [
    ['direct.mute', true],
    ['direct.unmute', false],
  ] as const) {
    serve(
      app,
      contracts[name],
      { preHandler: [requireAuth, requireDirect(db, 'workspace:read')] },
      async (request, { params: { conversationId } }) => {
        const { workspaceId } = currentMembership(request);
        const me = currentUser(request).id;
        const conversation = await loadConversation(db, workspaceId, me, conversationId);
        await db
          .update(directParticipants)
          .set({ muted })
          .where(
            and(
              eq(directParticipants.conversationId, conversation.id),
              eq(directParticipants.userId, me),
            ),
          );
        await announce(db, workspaceId, conversation.id, [me]);
        return undefined;
      },
    );
  }
}

/** The message a new one answers: in this same conversation, or not found. */
async function answeredInConversation(
  db: Database,
  conversationId: string,
  replyToId: string,
): Promise<string> {
  const gone = () => ApiError.notFound('The message you are replying to is no longer there');
  if (!isUuid(replyToId)) throw gone();
  const [row] = await db
    .select({ id: directMessages.id })
    .from(directMessages)
    .where(and(eq(directMessages.id, replyToId), eq(directMessages.conversationId, conversationId)))
    .limit(1);
  if (!row) throw gone();
  return row.id;
}
