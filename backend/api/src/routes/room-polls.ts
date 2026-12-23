import {
  type Database,
  holdLock,
  messages,
  publishEvent,
  recordAudit,
  roomPollOptions,
  roomPolls,
  roomPollVotes,
} from '@robis/database';
import {
  contracts,
  isRoomPollClosed,
  roomPollClosesProblem,
  roomPollPicksProblem,
} from '@robis/shared';
import { and, eq, gt, isNull, or, sql } from 'drizzle-orm';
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
import { rateLimit } from '../plugins/rate-limit.ts';
import { pollMessageIn, pollNotFound, pollOf } from '../polls/wire.ts';
import { loadChannel } from './channels.ts';
import { tellMentioned } from './message-mentions.ts';

/** Polls started and closed a minute: a person asking, not a script. */
const CHANGES_PER_MINUTE = 10;
/** Votes a minute: as many as quick reactions. */
const VOTES_PER_MINUTE = 60;
const MINUTE_MS = 60_000;

/**
 * Polls in chat rooms. A poll is a message whose words are the question,
 * so it lands, is quoted, pinned, saved, searched and deleted as any
 * message is; its answers and votes sit beside it. Every member reads
 * every room, so a poll is found as any member finds a message, and who
 * chose what is shown to all of them. Votes and closing are announced by
 * ids only on the room's existing events, so whoever hears them re-reads
 * the room through the same authorised route.
 */
export async function roomPollRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'room-polls', limit: CHANGES_PER_MINUTE, windowMs: MINUTE_MS });
  const voteLimited = rateLimit({
    name: 'room-poll-votes',
    limit: VOTES_PER_MINUTE,
    windowMs: MINUTE_MS,
  });

  serve(
    app,
    contracts['roomPolls.create'],
    { preHandler: [requireAuth, requireMembership(db, 'message:create'), limited] },
    async (request, { params: { channelId }, body }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const channel = await loadChannel(db, workspaceId, channelId);
      const closesAt = body.closesAt ? new Date(body.closesAt) : null;
      const problem = closesAt ? roomPollClosesProblem(closesAt, new Date()) : null;
      if (problem) throw ApiError.badRequest(problem, 'bad_closing_time');

      // The message, the poll and its answers together, or none of them.
      const made = await db.transaction(async (tx) => {
        const [message] = await tx
          .insert(messages)
          .values({ workspaceId, channelId: channel.id, authorId: user.id, body: body.question })
          .returning();
        await tx
          .insert(roomPolls)
          .values({ messageId: message!.id, workspaceId, multiple: body.multiple, closesAt });
        await tx
          .insert(roomPollOptions)
          .values(
            body.options.map((label, position) => ({ messageId: message!.id, position, label })),
          );
        return message!;
      });

      // After the commit, as a message is: the room re-reads and finds it whole.
      await publishEvent(db, {
        type: 'message.created',
        workspaceId,
        channelId: channel.id,
        messageId: made.id,
        actorId: user.id,
      });
      await tellMentioned(
        db,
        {
          workspaceId,
          actorId: user.id,
          channelId: channel.id,
          channelName: channel.name,
          messageId: made.id,
          text: made.body,
        },
        request.log,
      );

      return {
        message: {
          id: made.id,
          channelId: made.channelId,
          body: made.body,
          createdAt: made.createdAt,
        },
        poll: await pollOf(db, made.id, user.id),
      };
    },
  );

  serve(
    app,
    contracts['roomPolls.vote'],
    { preHandler: [requireAuth, requireMembership(db, 'message:create'), voteLimited] },
    async (request, { params: { messageId }, body }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const message = await pollMessageIn(db, workspaceId, messageId);
      const picks = body.optionIds.map((id) => id.toLowerCase());

      await db.transaction(async (tx) => {
        // Held against a close at the same moment: a vote counts only while it is open.
        const [poll] = await tx
          .select({
            multiple: roomPolls.multiple,
            closesAt: roomPolls.closesAt,
            closedAt: roomPolls.closedAt,
          })
          .from(roomPolls)
          .where(eq(roomPolls.messageId, message.id))
          .for('share');
        if (!poll) throw pollNotFound();
        if (isRoomPollClosed(poll, new Date())) {
          throw ApiError.conflict('This poll is closed', 'poll_closed');
        }
        const answers = await tx
          .select({ id: roomPollOptions.id })
          .from(roomPollOptions)
          .where(eq(roomPollOptions.messageId, message.id));
        const wrong = roomPollPicksProblem(
          picks,
          answers.map((answer) => answer.id),
          poll.multiple,
        );
        if (wrong) throw ApiError.badRequest(wrong, 'bad_picks');

        // One change of one person's picks at a time, so two at once cannot mix.
        await holdLock(tx, `room-poll:${message.id}:${user.id}`);
        await tx
          .delete(roomPollVotes)
          .where(and(eq(roomPollVotes.messageId, message.id), eq(roomPollVotes.userId, user.id)));
        if (picks.length > 0) {
          await tx
            .insert(roomPollVotes)
            .values(
              picks.map((optionId) => ({ optionId, messageId: message.id, userId: user.id })),
            );
        }
      });

      await publishEvent(db, {
        type: 'message.reacted',
        workspaceId,
        channelId: message.channelId,
        messageId: message.id,
        actorId: user.id,
      });
      return { poll: await pollOf(db, message.id, user.id) };
    },
  );

  serve(
    app,
    contracts['roomPolls.close'],
    { preHandler: [requireAuth, requireMembership(db, 'message:create'), limited] },
    async (request, { params: { messageId } }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const message = await pollMessageIn(db, workspaceId, messageId);
      if (message.authorId !== user.id) {
        throw ApiError.forbidden('Only whoever started a poll can close it');
      }

      // Closed once: a poll already closed, by hand or by its time, is left as it is.
      const closed = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(roomPolls)
          .set({ closedAt: sql`now()` })
          .where(
            and(
              eq(roomPolls.messageId, message.id),
              isNull(roomPolls.closedAt),
              or(isNull(roomPolls.closesAt), gt(roomPolls.closesAt, sql`now()`)),
            ),
          )
          .returning({ messageId: roomPolls.messageId });
        if (!row) return false;
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'message',
          entityId: message.id,
          eventType: 'poll.closed',
          payload: { channelId: message.channelId },
        });
        return true;
      });

      if (closed) {
        await publishEvent(db, {
          type: 'message.updated',
          workspaceId,
          channelId: message.channelId,
          messageId: message.id,
          actorId: user.id,
        });
      }
      return { poll: await pollOf(db, message.id, user.id) };
    },
  );
}
