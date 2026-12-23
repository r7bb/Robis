import {
  type AnswerReminderTarget,
  answerReminders,
  type Database,
  directAnswered,
  directMessages,
  directParticipants,
  type Executor,
  holdLock,
  messages,
  reminderAnswered,
  roomAnswered,
  setAnswerReminder,
} from '@robis/database';
import {
  ANSWER_REMINDERS_WAITING_MAX,
  type AnswerReminderChoice,
  answerReminderDueAt,
  contracts,
  isUuid,
} from '@robis/shared';
import { and, asc, count, eq, isNull, ne, not, or, type SQL, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { assertOpen, loadDirectMessage, notThere, requireDirect } from '../direct/access.ts';
import { ApiError } from '../errors.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** Sets and cancels a minute: a person choosing, not a script. */
const CHANGES_PER_MINUTE = 30;
/** Reads a minute: every open room and conversation asks, and asks again as messages arrive. */
const READS_PER_MINUTE = 120;
const MINUTE_MS = 60_000;

const reminderNotFound = () => ApiError.notFound('Reminder not found');

type Row = typeof answerReminders.$inferSelect;

/** A reminder as its author sees it. */
function wire(row: Row) {
  return {
    id: row.id,
    place: row.messageId ? ('room' as const) : ('direct' as const),
    messageId: (row.messageId ?? row.directMessageId)!,
    dueAt: row.dueAt,
  };
}

/**
 * The author's direct-message reminders only while they are still in the
 * conversation; a room's, always (every member reads every room).
 */
function stillInConversation(userId: string): SQL {
  return or(
    isNull(answerReminders.directMessageId),
    sql`exists (
      select 1 from ${directMessages}
      join ${directParticipants} on ${directParticipants.conversationId} = ${directMessages.conversationId}
      where ${directMessages.id} = ${answerReminders.directMessageId}
        and ${directParticipants.userId} = ${userId}
        and ${directParticipants.leftAt} is null
    )`,
  )!;
}

/**
 * Still waiting, as its author is shown it: not answered, and where they
 * can still read it. The cap counts these alone, so a reminder an answer
 * has already let go never stands in the way of a new one.
 */
function stillWaiting(userId: string): SQL {
  return and(not(reminderAnswered()), stillInConversation(userId))!;
}

/** The reminder on the message a new one is for: replaced, so it is not counted. */
function besides(target: AnswerReminderTarget): SQL {
  return 'messageId' in target
    ? or(isNull(answerReminders.messageId), ne(answerReminders.messageId, target.messageId))!
    : or(
        isNull(answerReminders.directMessageId),
        ne(answerReminders.directMessageId, target.directMessageId),
      )!;
}

/** How many of the caller's reminders here still wait, besides any on this message. */
async function waitingBesides(
  tx: Executor,
  workspaceId: string,
  userId: string,
  target: AnswerReminderTarget,
): Promise<number> {
  const [row] = await tx
    .select({ n: count() })
    .from(answerReminders)
    .where(
      and(
        eq(answerReminders.workspaceId, workspaceId),
        eq(answerReminders.userId, userId),
        stillWaiting(userId),
        besides(target),
      ),
    );
  return row?.n ?? 0;
}

/**
 * Remind me if no one answers. Set on a message of your own, a room's or a
 * direct one, for an hour, three, or tomorrow at 9:00 on your clock; the
 * worker tells you then unless someone else has written there since. A
 * room's message is found as any member finds it; a direct one only
 * through the caller's own place in its conversation, behind the same
 * gate as every direct route, so anyone else gets the same 404 as for a
 * message that is not there. Nobody sees, changes or learns of anyone
 * else's reminder: every read and write is of the caller's own rows.
 */
export async function answerReminderRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({
    name: 'answer-reminders',
    limit: CHANGES_PER_MINUTE,
    windowMs: MINUTE_MS,
  });
  const readLimited = rateLimit({
    name: 'answer-reminders-read',
    limit: READS_PER_MINUTE,
    windowMs: MINUTE_MS,
  });

  /**
   * Keep the reminder, refused when the message is answered already or the
   * caller has too many waiting, counted under a lock on them.
   */
  async function keep(
    workspaceId: string,
    userId: string,
    target: AnswerReminderTarget,
    answered: SQL<boolean>,
    when: { after: AnswerReminderChoice; timeZone: string },
  ) {
    const dueAt = answerReminderDueAt(when.after, new Date(), when.timeZone);
    return db.transaction(async (tx) => {
      await holdLock(tx, `answer-reminders:${workspaceId}:${userId}`);
      const [state] = await tx.execute<{ answered: boolean }>(sql`select ${answered} as answered`);
      if (state?.answered) {
        throw ApiError.conflict('Someone has answered this already', 'already_answered');
      }
      if ((await waitingBesides(tx, workspaceId, userId, target)) >= ANSWER_REMINDERS_WAITING_MAX) {
        throw ApiError.conflict(
          `You can have ${ANSWER_REMINDERS_WAITING_MAX} of these waiting; cancel one first`,
          'too_many',
        );
      }
      const made = await setAnswerReminder(tx, { workspaceId, userId, dueAt, ...target });
      return { reminder: wire(made) };
    });
  }

  serve(
    app,
    contracts['answerReminders.set'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read'), limited] },
    async (request, { params: { messageId }, body }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      if (!isUuid(messageId)) throw ApiError.notFound('Message not found');
      const [message] = await db
        .select({ authorId: messages.authorId })
        .from(messages)
        .where(and(eq(messages.id, messageId), eq(messages.workspaceId, workspaceId)))
        .limit(1);
      if (!message) throw ApiError.notFound('Message not found');
      if (message.authorId !== user.id) {
        throw ApiError.forbidden('Only its author can be reminded about a message');
      }
      return keep(workspaceId, user.id, { messageId }, roomAnswered(messageId), body);
    },
  );

  serve(
    app,
    contracts['answerReminders.setDirect'],
    { preHandler: [requireAuth, requireDirect(db, 'workspace:read'), limited] },
    async (request, { params: { messageId }, body }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const message = await loadDirectMessage(db, workspaceId, user.id, messageId);
      // Someone else's words in a conversation the caller shares: still not theirs to set.
      if (message.authorId !== user.id) throw notThere();
      // Closed, nobody can answer: nothing to wait for.
      assertOpen(message.conversation);
      return keep(
        workspaceId,
        user.id,
        { directMessageId: message.id },
        directAnswered(message.id),
        body,
      );
    },
  );

  serve(
    app,
    contracts['answerReminders.list'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read'), readLimited] },
    async (request) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      const rows = await db
        .select()
        .from(answerReminders)
        .where(
          and(
            eq(answerReminders.workspaceId, workspaceId),
            eq(answerReminders.userId, user.id),
            stillWaiting(user.id),
          ),
        )
        .orderBy(asc(answerReminders.dueAt))
        .limit(ANSWER_REMINDERS_WAITING_MAX);
      return { reminders: rows.map(wire) };
    },
  );

  serve(
    app,
    contracts['answerReminders.cancel'],
    { preHandler: [requireAuth, requireMembership(db, 'channel:read'), limited] },
    async (request, { params: { reminderId } }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);
      if (!isUuid(reminderId)) throw reminderNotFound();
      // Anyone else's is the same 404 as one that is not there. Its job then finds nothing.
      const deleted = await db
        .delete(answerReminders)
        .where(
          and(
            eq(answerReminders.id, reminderId),
            eq(answerReminders.workspaceId, workspaceId),
            eq(answerReminders.userId, user.id),
          ),
        )
        .returning({ id: answerReminders.id });
      if (deleted.length === 0) throw reminderNotFound();
      return { deleted: true as const };
    },
  );
}
