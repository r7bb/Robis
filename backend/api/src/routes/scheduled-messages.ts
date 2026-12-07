import {
  type Database,
  scheduledMessages,
  scheduleMessage,
  sendScheduledMessage,
} from '@robis/database';
import { contracts, isUuid, SCHEDULE_MAX_DAYS, SCHEDULED_PER_USER } from '@robis/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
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
import { loadChannel } from './channels.ts';

/** Schedules, cancels and sends a minute: a person, not a script. */
const SCHEDULING_PER_MINUTE = 30;
/** Sooner than this is just sending it. */
const SOONEST_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const notFound = () => ApiError.notFound('Scheduled message not found');

/** Why a message cannot be sent at `sendAt`, or null when it can. */
function timeRefusal(sendAt: Date, now: number): string | null {
  if (sendAt.getTime() < now + SOONEST_MS) return 'Choose a time at least a minute from now';
  if (sendAt.getTime() > now + SCHEDULE_MAX_DAYS * DAY_MS) {
    return `A message can be scheduled at most ${SCHEDULE_MAX_DAYS} days ahead`;
  }
  return null;
}

/** The wire shape: the author knows who wrote it. */
function wire(row: typeof scheduledMessages.$inferSelect) {
  return {
    id: row.id,
    channelId: row.channelId,
    body: row.body,
    sendAt: row.sendAt,
    createdAt: row.createdAt,
  };
}

/**
 * Scheduled messages: written now, sent later by the worker, seen by their
 * author alone until then. Each person may have `SCHEDULED_PER_USER`
 * waiting in a workspace, counted under a lock on them.
 */
export async function scheduledMessageRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({
    name: 'scheduled-messages',
    limit: SCHEDULING_PER_MINUTE,
    windowMs: 60_000,
  });

  /** One of the caller's own scheduled messages here, or a 404. */
  async function ownScheduled(workspaceId: string, userId: string, scheduledId: string) {
    if (!isUuid(scheduledId)) throw notFound();
    const [row] = await db
      .select({ id: scheduledMessages.id })
      .from(scheduledMessages)
      .where(
        and(
          eq(scheduledMessages.id, scheduledId),
          eq(scheduledMessages.workspaceId, workspaceId),
          eq(scheduledMessages.authorId, userId),
        ),
      )
      .limit(1);
    if (!row) throw notFound();
    return row;
  }

  serve(
    app,
    contracts['scheduledMessages.create'],
    { preHandler: [requireAuth, requireMembership(db, 'message:create'), limited] },
    async (request, { params: { channelId }, body }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      await loadChannel(db, workspaceId, channelId);
      const sendAt = new Date(body.sendAt);
      const refused = timeRefusal(sendAt, Date.now());
      if (refused) throw ApiError.badRequest(refused, 'bad_send_at');

      const scheduled = await db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${`scheduled:${workspaceId}:${user.id}`}))`,
        );
        const [{ count } = { count: 0 }] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(scheduledMessages)
          .where(
            and(
              eq(scheduledMessages.workspaceId, workspaceId),
              eq(scheduledMessages.authorId, user.id),
            ),
          );
        if (count >= SCHEDULED_PER_USER) {
          throw ApiError.badRequest(
            `You can have ${SCHEDULED_PER_USER} messages waiting; send or cancel one first`,
            'scheduled_full',
          );
        }
        return scheduleMessage(tx, {
          workspaceId,
          channelId,
          authorId: user.id,
          body: body.body,
          sendAt,
        });
      });
      return { scheduled: wire(scheduled) };
    },
  );

  serve(
    app,
    contracts['scheduledMessages.list'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read')] },
    async (request) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const rows = await db
        .select()
        .from(scheduledMessages)
        .where(
          and(
            eq(scheduledMessages.workspaceId, workspaceId),
            eq(scheduledMessages.authorId, user.id),
          ),
        )
        .orderBy(asc(scheduledMessages.sendAt))
        .limit(SCHEDULED_PER_USER);
      return { scheduled: rows.map(wire) };
    },
  );

  serve(
    app,
    contracts['scheduledMessages.delete'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read'), limited] },
    async (request, { params: { scheduledId } }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const { id } = await ownScheduled(workspaceId, user.id, scheduledId);
      // The job made for it finds no row and does nothing.
      await db.delete(scheduledMessages).where(eq(scheduledMessages.id, id));
      return { deleted: true as const };
    },
  );

  serve(
    app,
    contracts['scheduledMessages.sendNow'],
    { preHandler: [requireAuth, requireMembership(db, 'message:create'), limited] },
    async (request, { params: { scheduledId } }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const { id } = await ownScheduled(workspaceId, user.id, scheduledId);
      const sent = await sendScheduledMessage(db, id, { now: true });
      // Sent by the worker in the moment between: nothing left to send.
      if (!sent) throw notFound();
      return { messageId: sent.messageId };
    },
  );
}
