import {
  type Database,
  decodeCursor,
  directConversations,
  directMessages,
  directParticipants,
  encodeCursor,
  leaveConversation,
  memberNow,
  pairKeyOf,
  recordAudit,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { contracts, DIRECT_STARTS_PER_DAY, isUuid } from '@robis/shared';
import { and, desc, eq, isNull, type SQL, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { auditActor, currentMembership, currentUser, requireAuth } from '../plugins/authz.ts';
import { rateLimit, strike } from '../plugins/rate-limit.ts';
import { quoteOf } from '../routes/message-replies.ts';
import { assertOpen, loadConversation, notThere, requireDirect } from './access.ts';
import { assertUnblocked } from './blocks.ts';
import { directReadLimit, directReadMarkLimit, directSettingLimit } from './limits.ts';
import { announce, readNotices, tellDirect } from './tell.ts';
import {
  conversationsWire,
  directMessageWire,
  directReplyQuotes,
  myConversations,
  readDirectMessages,
  unreadIn,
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
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
        memberNow(),
      ),
    )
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

/** A day, for the count of new conversations. */
const DAY_MS = 86_400_000;
/** Messages a person may send a minute across their conversations: a person typing, not a script. */
const DIRECT_MESSAGES_PER_MINUTE = 60;

/**
 * At most `DIRECT_STARTS_PER_DAY` new conversations a day each, per
 * workspace: enough for anyone talking to colleagues, too few to spam them.
 */
async function assertStartsLeft(request: FastifyRequest, workspaceId: string, me: string) {
  const count = await strike(
    request.server.rateStore,
    'direct-starts',
    `${workspaceId}:${me}`,
    DAY_MS,
  );
  if (count > DIRECT_STARTS_PER_DAY) {
    throw new ApiError(
      429,
      'direct_starts',
      `You can start ${DIRECT_STARTS_PER_DAY} new conversations a day; carry on in one you have`,
    );
  }
}

/**
 * The conversation a start asks for: a pair already talking is theirs again
 * and costs nothing of the day's starts; anything new is counted first.
 */
async function findOrMake(
  request: FastifyRequest,
  db: Database,
  workspaceId: string,
  me: string,
  userIds: string[],
): Promise<{ id: string; created: boolean }> {
  const other = userIds.length === 1 ? userIds[0]! : null;
  const existing = other ? await openPair(db, workspaceId, pairKeyOf(me, other)) : null;
  if (existing) return { id: existing, created: false };
  await assertStartsLeft(request, workspaceId, me);
  if (other) return startPair(db, workspaceId, me, other);
  return { id: await makeGroup(db, workspaceId, me, userIds), created: true };
}

/** The pair's open 1:1, or a new one; two starting it at once share one. */
async function startPair(db: Database, workspaceId: string, me: string, other: string) {
  const existing = await openPair(db, workspaceId, pairKeyOf(me, other));
  if (existing) return { id: existing, created: false };
  // The unique key lets one racing request in; the other reads what it made.
  const made = await makePair(db, workspaceId, me, other);
  if (made) return { id: made, created: true };
  const raced = await openPair(db, workspaceId, pairKeyOf(me, other));
  if (!raced) throw notThere();
  return { id: raced, created: false };
}

/**
 * A new group, every time: adding someone to a conversation would let them
 * read what was written before they were in it, so a different set of
 * people is a different conversation.
 */
async function makeGroup(db: Database, workspaceId: string, me: string, others: string[]) {
  return db.transaction(async (tx) => {
    const [made] = await tx
      .insert(directConversations)
      .values({ workspaceId, isGroup: true, createdById: me })
      .returning({ id: directConversations.id });
    await tx
      .insert(directParticipants)
      .values([me, ...others].map((userId) => ({ conversationId: made!.id, userId, workspaceId })));
    return made!.id;
  });
}

export async function directRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const readLimit = directReadLimit();
  const markLimit = directReadMarkLimit();
  const settingLimit = directSettingLimit();
  const sendLimit = rateLimit({
    name: 'direct-messages',
    limit: DIRECT_MESSAGES_PER_MINUTE,
    windowMs: 60_000,
  });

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
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), readLimit] },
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
      if (new Set(userIds).size !== userIds.length) {
        throw ApiError.badRequest('Name each person once', 'direct_duplicate');
      }
      for (const userId of userIds) await assertReachable(db, workspaceId, me, userId);
      await assertUnblocked(db, workspaceId, me, userIds);

      const { id, created } = await findOrMake(request, db, workspaceId, me, userIds);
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
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), readLimit] },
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
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), readLimit] },
    async (request, { params: { conversationId }, query }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const conversation = await loadConversation(db, workspaceId, me, conversationId);

      const filters: SQL[] = [];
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

      const rows = await readDirectMessages(db, {
        workspaceId,
        conversationId: conversation.id,
        me,
        where: and(...filters),
        orderBy: [desc(directMessages.createdAt), desc(directMessages.id)],
        limit: query.limit,
      });
      const last = rows.at(-1);
      return {
        messages: rows,
        nextCursor: rows.length === query.limit && last ? encodeCursor(last.id) : null,
      };
    },
  );

  serve(
    app,
    contracts['direct.send'],
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), sendLimit] },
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
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), markLimit] },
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

  serve(
    app,
    contracts['direct.markUnread'],
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), markLimit] },
    async (request, { params: { conversationId }, body: { messageId } }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const conversation = await loadConversation(db, workspaceId, me, conversationId);
      // Only a message of this conversation; the same 404 as anything not yours.
      const message = sql`(select created_at from direct_messages
        where id = ${messageId}::uuid and conversation_id = ${conversation.id}::uuid)`;
      // A millisecond before the message (to the millisecond, as the app reads
      // times), so it is the first counted; asked for, so it may move back.
      const [row] = await db
        .update(directParticipants)
        .set({ lastReadAt: sql`date_trunc('milliseconds', ${message}) - interval '1 millisecond'` })
        .where(
          and(
            eq(directParticipants.conversationId, conversation.id),
            eq(directParticipants.userId, me),
            sql`${message} is not null`,
          ),
        )
        .returning({ lastReadAt: directParticipants.lastReadAt });
      if (!row?.lastReadAt) throw notThere();
      // Counted as the list counts it, so the two never disagree.
      const unread = (await unreadIn(db, [conversation.id], me)).get(conversation.id) ?? 0;
      // Your other tabs, and nobody else's: where you are is yours.
      await announce(db, workspaceId, conversation.id, [me]);
      return { lastReadAt: row.lastReadAt, unread };
    },
  );

  /*
   * Leaving: for good, as leaving the workspace is. The others are told
   * their conversation changed (it may now be read-only); nothing says
   * more than that, and their copies of the words stay theirs.
   */
  serve(
    app,
    contracts['direct.leave'],
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), settingLimit] },
    async (request, { params: { conversationId } }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const conversation = await loadConversation(db, workspaceId, me, conversationId);
      const left = await db.transaction((tx) => leaveConversation(tx, conversation.id, me));
      if (!left) throw notThere();
      await announce(db, workspaceId, conversation.id);
      await announce(db, workspaceId, conversation.id, [me]);
      return undefined;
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
      { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), settingLimit] },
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
