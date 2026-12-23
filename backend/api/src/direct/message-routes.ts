import {
  type Database,
  directMessages,
  directReactions,
  holdLock,
  queueDirectImagePurge,
  settleNotices,
} from '@robis/database';
import { contracts, PINS_PER_CHANNEL } from '@robis/shared';
import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { currentMembership, currentUser, requireAuth } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import {
  assertOpen,
  loadConversation,
  loadDirectMessage,
  notThere,
  requireDirect,
} from './access.ts';
import { directReadLimit } from './limits.ts';
import { readersIn } from './readers.ts';
import { announce } from './tell.ts';
import { directReactionsOf, readDirectMessage, readDirectMessages } from './wire.ts';

/** Reactions a minute, as a room's: someone answering, not a script. */
const REACTIONS_PER_MINUTE = 60;
/** Pins and unpins a minute, as a room's. */
const PINS_PER_MINUTE = 30;
/** Edits and deletes a minute: each tells every participant's open pages, so a script is held. */
const CHANGES_PER_MINUTE = 60;

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Refuses a pin past the conversation's limit (a room's), counted under a lock on it. */
async function assertRoomForPin(tx: Tx, conversationId: string): Promise<void> {
  await holdLock(tx, `direct-pins:${conversationId}`);
  const [{ count } = { count: 0 }] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(directMessages)
    .where(
      and(eq(directMessages.conversationId, conversationId), isNotNull(directMessages.pinnedAt)),
    );
  if (count >= PINS_PER_CHANNEL) {
    throw ApiError.badRequest(
      `A conversation holds ${PINS_PER_CHANNEL} pins; take one off first`,
      'pins_full',
    );
  }
}

/**
 * What can happen to a direct message once it is written: its author
 * changes or deletes it; anyone in the conversation reacts to it or pins
 * it. Every route finds the message through the caller's own place in its
 * conversation (`loadDirectMessage`), so anyone else, admins and owners
 * included, gets the same 404 as for a message that never was. Nothing is
 * audited: what happens inside a conversation is its participants' alone.
 */
export async function directMessageRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const reactLimit = rateLimit({
    name: 'direct-reactions',
    limit: REACTIONS_PER_MINUTE,
    windowMs: 60_000,
  });
  const pinLimit = rateLimit({ name: 'direct-pins', limit: PINS_PER_MINUTE, windowMs: 60_000 });
  const changeLimit = rateLimit({
    name: 'direct-changes',
    limit: CHANGES_PER_MINUTE,
    windowMs: 60_000,
  });

  /** The message as it now stands, for its participants. */
  async function standing(workspaceId: string, conversationId: string, me: string, id: string) {
    const message = await readDirectMessage(db, { workspaceId, conversationId, me, messageId: id });
    if (!message) throw notThere();
    return message;
  }

  serve(
    app,
    contracts['direct.update'],
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), changeLimit] },
    async (request, { params: { messageId }, body: input }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const message = await loadDirectMessage(db, workspaceId, me, messageId);
      if (message.authorId !== me) throw ApiError.forbidden('Only its author may change a message');
      assertOpen(message.conversation);
      await db
        .update(directMessages)
        .set({ body: input.body, editedAt: new Date() })
        .where(eq(directMessages.id, message.id));
      await announce(db, workspaceId, message.conversation.id);
      return { message: await standing(workspaceId, message.conversation.id, me, message.id) };
    },
  );

  /*
   * Its author's alone, closed conversation or not: taking back your own
   * words is always yours. Nobody else may, as there is nobody else who
   * can read it. Its picture goes with it; a notice it alone made goes too.
   */
  serve(
    app,
    contracts['direct.delete'],
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), changeLimit] },
    async (request, { params: { messageId } }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const message = await loadDirectMessage(db, workspaceId, me, messageId);
      if (message.authorId !== me) throw ApiError.forbidden('Only its author may delete a message');
      await db.transaction(async (tx) => {
        await queueDirectImagePurge(tx, eq(directMessages.id, message.id));
        await tx.delete(directMessages).where(eq(directMessages.id, message.id));
        await settleNotices(tx, message.conversation.id);
      });
      await announce(db, workspaceId, message.conversation.id);
      return undefined;
    },
  );

  for (const [name, on] of [
    ['direct.react', true],
    ['direct.unreact', false],
  ] as const) {
    serve(
      app,
      contracts[name],
      { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), reactLimit] },
      async (request, { params: { messageId, reaction } }) => {
        const { workspaceId } = currentMembership(request);
        const me = currentUser(request).id;
        const message = await loadDirectMessage(db, workspaceId, me, messageId);
        assertOpen(message.conversation);
        if (on) {
          await db
            .insert(directReactions)
            .values({ messageId: message.id, userId: me, reaction })
            .onConflictDoNothing();
        } else {
          await db
            .delete(directReactions)
            .where(
              and(
                eq(directReactions.messageId, message.id),
                eq(directReactions.userId, me),
                eq(directReactions.reaction, reaction),
              ),
            );
        }
        await announce(db, workspaceId, message.conversation.id);
        return { reactions: await directReactionsOf(db, message.id, me) };
      },
    );
  }

  for (const [name, pinned] of [
    ['direct.pin', true],
    ['direct.unpin', false],
  ] as const) {
    serve(
      app,
      contracts[name],
      { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), pinLimit] },
      async (request, { params: { messageId } }) => {
        const { workspaceId } = currentMembership(request);
        const me = currentUser(request).id;
        const message = await loadDirectMessage(db, workspaceId, me, messageId);
        assertOpen(message.conversation);
        await db.transaction(async (tx) => {
          if (pinned) await assertRoomForPin(tx, message.conversation.id);
          // Left alone when already as asked, so a pin keeps when and by whom.
          await tx
            .update(directMessages)
            .set(
              pinned ? { pinnedAt: new Date(), pinnedBy: me } : { pinnedAt: null, pinnedBy: null },
            )
            .where(
              and(
                eq(directMessages.id, message.id),
                pinned
                  ? sql`${directMessages.pinnedAt} is null`
                  : sql`${directMessages.pinnedAt} is not null`,
              ),
            );
        });
        await announce(db, workspaceId, message.conversation.id);
        return { message: await standing(workspaceId, message.conversation.id, me, message.id) };
      },
    );
  }

  serve(
    app,
    contracts['direct.pins'],
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), directReadLimit()] },
    async (request, { params: { conversationId } }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const conversation = await loadConversation(db, workspaceId, me, conversationId);
      const rows = await readDirectMessages(db, {
        workspaceId,
        conversationId: conversation.id,
        me,
        where: isNotNull(directMessages.pinnedAt),
        orderBy: [desc(directMessages.pinnedAt), desc(directMessages.id)],
        limit: PINS_PER_CHANNEL,
      });
      return {
        pins: rows.flatMap((row) => (row.pinnedAt ? [{ ...row, pinnedAt: row.pinnedAt }] : [])),
      };
    },
  );

  // Read receipts: how far the others still in it have read, found through
  // the caller's own place in it like every other route here (readers.ts).
  serve(
    app,
    contracts['direct.readers'],
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), directReadLimit()] },
    async (request, { params: { conversationId } }) => {
      const { workspaceId } = currentMembership(request);
      const me = currentUser(request).id;
      const conversation = await loadConversation(db, workspaceId, me, conversationId);
      return { readers: await readersIn(db, workspaceId, conversation.id, me) };
    },
  );
}
