import { and, eq, type SQL, type SQLWrapper, sql } from 'drizzle-orm';
import type { Executor } from './index.ts';
import { enqueue } from './queue.ts';
import { answerReminders, directMessages, messages } from './schema.ts';

/**
 * Remind me if no one answers, the parts both the API and the worker need:
 * what counts as an answer, in SQL, and keeping a reminder together with
 * the job that fires it. The rule itself is `answersMessage` in
 * @robis/shared; the two conditions below say the same thing to Postgres.
 */

/** The job that fires one reminder, delayed to its moment. */
export const NO_ANSWER_JOB = 'notify.no_answer';

export type NoAnswerJob = { id: string };

/**
 * Whether someone other than its author has written in the message's room
 * since it, or quoted it. Reads only ids, authors, rooms, times and quotes,
 * never words.
 */
export function roomAnswered(messageId: SQLWrapper | string): SQL<boolean> {
  return sql<boolean>`exists (
    select 1 from ${messages} as asked
    join ${messages} as later on later.channel_id = asked.channel_id
    where asked.id = ${messageId}
      and later.id <> asked.id
      and later.author_id <> asked.author_id
      and (later.created_at > asked.created_at or later.reply_to_id = asked.id)
  )`;
}

/** The same for a direct message, within its conversation. */
export function directAnswered(directMessageId: SQLWrapper | string): SQL<boolean> {
  return sql<boolean>`exists (
    select 1 from ${directMessages} as asked
    join ${directMessages} as later on later.conversation_id = asked.conversation_id
    where asked.id = ${directMessageId}
      and later.id <> asked.id
      and later.author_id <> asked.author_id
      and (later.created_at > asked.created_at or later.reply_to_id = asked.id)
  )`;
}

/** Answered, whichever kind of message the reminder is on. */
export function reminderAnswered(): SQL<boolean> {
  return sql<boolean>`(${roomAnswered(answerReminders.messageId)} or ${directAnswered(answerReminders.directMessageId)})`;
}

export type AnswerReminderTarget = { messageId: string } | { directMessageId: string };

/** The reminder already on a message, by which column names it. */
function onMessage(target: AnswerReminderTarget): SQL {
  return 'messageId' in target
    ? eq(answerReminders.messageId, target.messageId)
    : eq(answerReminders.directMessageId, target.directMessageId);
}

/**
 * Keep a reminder and the job that fires it together: a rolled-back one
 * leaves no job, and a committed one cannot lose it. Any reminder already
 * on the message is replaced; its job then finds no row and does nothing.
 */
export async function setAnswerReminder(
  tx: Executor,
  row: { workspaceId: string; userId: string; dueAt: Date } & AnswerReminderTarget,
) {
  await tx.delete(answerReminders).where(onMessage(row));
  const [made] = await tx
    .insert(answerReminders)
    .values({
      workspaceId: row.workspaceId,
      userId: row.userId,
      messageId: 'messageId' in row ? row.messageId : null,
      directMessageId: 'directMessageId' in row ? row.directMessageId : null,
      dueAt: row.dueAt,
    })
    .returning();
  await enqueue(tx, NO_ANSWER_JOB, { id: made!.id } satisfies NoAnswerJob, {
    delayMs: Math.max(0, row.dueAt.getTime() - Date.now()),
  });
  return made!;
}

/**
 * How early a job may claim its reminder: the job's time and the row's are
 * read from two clocks that can differ by a moment.
 */
const CLAIM_EARLY = sql`interval '1 minute'`;

/**
 * Claim a reminder that has come due by deleting it, so of two runs (a job
 * redelivered) only one goes on, with whether its message has been
 * answered since. Null when there is nothing to claim: cancelled, replaced,
 * or gone with its message.
 */
export async function claimAnswerReminder(tx: Executor, id: string) {
  const [claimed] = await tx
    .delete(answerReminders)
    .where(and(eq(answerReminders.id, id), sql`${answerReminders.dueAt} <= now() + ${CLAIM_EARLY}`))
    .returning({
      id: answerReminders.id,
      workspaceId: answerReminders.workspaceId,
      userId: answerReminders.userId,
      messageId: answerReminders.messageId,
      directMessageId: answerReminders.directMessageId,
      answered: reminderAnswered(),
    });
  return claimed ?? null;
}
