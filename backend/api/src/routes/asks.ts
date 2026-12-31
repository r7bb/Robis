import {
  asks,
  channels,
  type Database,
  memberNow,
  messages,
  notify,
  publishEvent,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  ASKS_PER_MINUTE,
  askChange,
  askRefusal,
  askState,
  can,
  contracts,
  isUuid,
  plainWords,
} from '@robis/shared';
import { and, asc, desc, eq, inArray, isNull, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
  requirePicture,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { readableWorkspaces } from './overview.ts';

/** How much of the message a notification and the home carry. */
const EXCERPT_LENGTH = 140;
/** Reads of your own asks a minute: the home and its refreshes, not a script. */
const READS_PER_MINUTE = 120;
/** Open asks the home lists at most, across every workspace. */
const MINE_SHOWN = 30;

const asker = alias(users, 'asker');
const askee = alias(users, 'askee');

type AskRow = {
  ask: typeof asks.$inferSelect;
  askedByName: string | null;
  askedOfName: string;
};

/** An ask as the API shows it. */
function askWire({ ask, askedByName, askedOfName }: AskRow) {
  return {
    id: ask.id,
    messageId: ask.messageId,
    channelId: ask.channelId,
    askedById: ask.askedById,
    askedByName,
    askedOfId: ask.askedOfId,
    askedOfName,
    dueOn: ask.dueOn,
    state: askState(ask),
    createdAt: ask.createdAt,
    resolvedAt: ask.resolvedAt,
    resolvedById: ask.resolvedById,
  };
}

/** Asks with the names of who asked and who was asked. */
function askRows(db: Database, where: SQL | undefined) {
  return db
    .select({ ask: asks, askedByName: asker.name, askedOfName: askee.name })
    .from(asks)
    .leftJoin(asker, eq(asker.id, asks.askedById))
    .innerJoin(askee, eq(askee.id, asks.askedOfId))
    .where(where);
}

/** The ask on each of these messages, by message id, for a page of a room's history. */
export async function asksOn(db: Database, workspaceId: string, messageIds: readonly string[]) {
  if (messageIds.length === 0) return new Map<string, ReturnType<typeof askWire>>();
  const rows = await askRows(
    db,
    and(eq(asks.workspaceId, workspaceId), inArray(asks.messageId, [...messageIds])),
  );
  return new Map(rows.map((row) => [row.ask.messageId, askWire(row)]));
}

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

/**
 * Make the ask, replacing a closed one on the same message, under a lock on
 * the message's row so two asks at once cannot both pass the check.
 */
async function placeAsk(
  tx: Tx,
  values: typeof asks.$inferInsert & { askedById: string },
): Promise<typeof asks.$inferSelect> {
  await tx
    .select({ id: messages.id })
    .from(messages)
    .where(eq(messages.id, values.messageId))
    .for('update');
  const [existing] = await tx.select().from(asks).where(eq(asks.messageId, values.messageId));
  const refused = askRefusal(
    { askerId: values.askedById, askedOfId: values.askedOfId },
    existing ?? null,
  );
  if (refused === 'self') {
    throw ApiError.badRequest('Ask someone else; a note to yourself is a reminder', 'ask_self');
  }
  if (refused === 'already_asked') {
    throw ApiError.conflict('This message is already asked of someone', 'already_asked');
  }
  if (existing) await tx.delete(asks).where(eq(asks.id, existing.id));
  const [made] = await tx.insert(asks).values(values).returning();
  return made!;
}

/**
 * Asks from chat: a message turned into a question or a request for one
 * member, needed by a day if there is one. The one asked is told, and it
 * waits in their Needs you until they mark it answered or the asker
 * resolves it; either may open it again. Anyone who may post in the room
 * may ask (guests too, as they chat); a stranger to the workspace gets 404,
 * as for its messages.
 */
export async function askRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'asks', limit: ASKS_PER_MINUTE, windowMs: 60_000 });
  const readLimited = rateLimit({ name: 'asks-read', limit: READS_PER_MINUTE, windowMs: 60_000 });

  serve(
    app,
    contracts['asks.create'],
    { preHandler: [requireAuth, requireMembership(db, 'message:create'), limited] },
    async (request, { params: { messageId }, body }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      if (!isUuid(messageId)) throw ApiError.notFound('Message not found');

      const [message] = await db
        .select({
          id: messages.id,
          channelId: messages.channelId,
          body: messages.body,
          channelName: channels.name,
        })
        .from(messages)
        .innerJoin(channels, eq(channels.id, messages.channelId))
        .where(and(eq(messages.id, messageId), eq(messages.workspaceId, workspaceId)))
        .limit(1);
      if (!message) throw ApiError.notFound('Message not found');

      const [askedOf] = await db
        .select({ name: users.name })
        .from(workspaceMembers)
        .innerJoin(users, eq(users.id, workspaceMembers.userId))
        .where(
          and(
            eq(workspaceMembers.workspaceId, workspaceId),
            eq(workspaceMembers.userId, body.askedOfId),
            memberNow(),
          ),
        )
        .limit(1);
      if (!askedOf) throw ApiError.badRequest('Ask someone in this workspace', 'not_a_member');

      const ask = await db.transaction((tx) =>
        placeAsk(tx, {
          workspaceId,
          channelId: message.channelId,
          messageId,
          askedById: user.id,
          askedOfId: body.askedOfId,
          dueOn: body.dueOn ?? null,
        }),
      );

      await publishEvent(db, {
        type: 'message.updated',
        workspaceId,
        channelId: message.channelId,
        messageId,
        actorId: user.id,
      });
      try {
        await notify(db, [
          {
            userId: body.askedOfId,
            workspaceId,
            actorId: user.id,
            kind: 'ask',
            entityType: 'message',
            entityId: messageId,
            // Each ask once: asking again after it closed is a new ask, a new id.
            dedupeKey: `ask:${ask.id}`,
            payload: {
              channelId: message.channelId,
              messageId,
              title: `#${message.channelName}`,
              excerpt: plainWords(message.body).slice(0, EXCERPT_LENGTH),
              dueOn: ask.dueOn,
            },
          },
        ]);
      } catch (error) {
        // The ask is made and shown; a failed notice is logged, not a failed ask.
        request.log.warn({ err: error, askId: ask.id }, 'ask notification not sent');
      }

      return { ask: askWire({ ask, askedByName: user.name, askedOfName: askedOf.name }) };
    },
  );

  serve(
    app,
    contracts['asks.update'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read'), limited] },
    async (request, { params: { askId }, body }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      if (!isUuid(askId)) throw ApiError.notFound('Ask not found');
      const where = and(eq(asks.id, askId), eq(asks.workspaceId, workspaceId));

      const [found] = await db.select().from(asks).where(where).limit(1);
      if (!found) throw ApiError.notFound('Ask not found');
      const change = askChange(found, user.id, body.resolved);
      if (change === 'refused') {
        throw ApiError.forbidden('Only whoever asked, or the one asked, may do that');
      }
      // Already as asked: said as it stands, so a second press changes nothing.
      if (change === 'unchanged') return { ask: await one(askId) };

      await db
        .update(asks)
        .set(
          body.resolved
            ? { resolvedAt: new Date(), resolvedById: user.id }
            : { resolvedAt: null, resolvedById: null },
        )
        .where(where);
      await publishEvent(db, {
        type: 'message.updated',
        workspaceId,
        channelId: found.channelId,
        messageId: found.messageId,
        actorId: user.id,
      });
      return { ask: await one(askId) };
    },
  );

  /** One ask as it now stands. */
  async function one(askId: string) {
    const [row] = await askRows(db, eq(asks.id, askId));
    if (!row) throw ApiError.notFound('Ask not found');
    return askWire(row);
  }

  serve(
    app,
    contracts['asks.mine'],
    { preHandler: [requireAuth, requirePicture, readLimited] },
    async (request) => {
      const user = currentUser(request);
      const readable = (await readableWorkspaces(db, user)).filter((w) =>
        can(w.role, 'channel:read'),
      );
      if (readable.length === 0) return { asks: [] };
      const rows = await db
        .select({
          ask: asks,
          askedByName: asker.name,
          askedOfName: askee.name,
          workspaceName: workspaces.name,
          channelName: channels.name,
          body: messages.body,
          replied: sql<boolean>`exists (
            select 1 from messages as reply
            where reply.reply_to_id = ${asks.messageId}
              and reply.author_id = ${asks.askedOfId}
              and reply.created_at >= ${asks.createdAt}
          )`,
        })
        .from(asks)
        .innerJoin(askee, eq(askee.id, asks.askedOfId))
        .leftJoin(asker, eq(asker.id, asks.askedById))
        .innerJoin(messages, eq(messages.id, asks.messageId))
        .innerJoin(channels, eq(channels.id, asks.channelId))
        .innerJoin(workspaces, eq(workspaces.id, asks.workspaceId))
        .where(
          and(
            eq(asks.askedOfId, user.id),
            isNull(asks.resolvedAt),
            inArray(
              asks.workspaceId,
              readable.map((w) => w.id),
            ),
          ),
        )
        // What is due first (undated last), then the newest.
        .orderBy(sql`${asks.dueOn} asc nulls last`, desc(asks.createdAt), asc(asks.id))
        .limit(MINE_SHOWN);
      return {
        asks: rows.map((row) => ({
          ...askWire(row),
          workspaceId: row.ask.workspaceId,
          workspaceName: row.workspaceName,
          channelName: row.channelName,
          excerpt: plainWords(row.body).slice(0, EXCERPT_LENGTH),
          replied: Boolean(row.replied),
        })),
      };
    },
  );
}
