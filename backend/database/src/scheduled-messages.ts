import { randomUUID } from 'node:crypto';
import { can, type Role } from '@robis/shared';
import { and, eq, lte, sql } from 'drizzle-orm';
import { publishEvent } from './events.ts';
import type { Database, Executor } from './index.ts';
import { memberNow } from './queries.ts';
import { enqueue } from './queue.ts';
import { messages, scheduledMessages, workspaceMembers } from './schema.ts';

/** The job that sends one scheduled message, delayed to its moment. */
export const SCHEDULED_MESSAGE_JOB = 'messages.send-scheduled';

export type ScheduledMessageJob = { id: string };

/**
 * Keep a message to send later, and the job that sends it, together: a
 * rolled-back schedule leaves no job, and a committed one cannot lose it.
 */
export async function scheduleMessage(
  tx: Executor,
  row: { workspaceId: string; channelId: string; authorId: string; body: string; sendAt: Date },
) {
  const [scheduled] = await tx.insert(scheduledMessages).values(row).returning();
  await enqueue(tx, SCHEDULED_MESSAGE_JOB, { id: scheduled!.id } satisfies ScheduledMessageJob, {
    delayMs: Math.max(0, row.sendAt.getTime() - Date.now()),
  });
  return scheduled!;
}

/** What was posted when a scheduled message went out. */
export type SentScheduled = {
  messageId: string;
  workspaceId: string;
  channelId: string;
  authorId: string;
};

/**
 * Post a scheduled message: claimed by deleting its row, so of two runs
 * (a redelivered job, Send now beside the timer) only one posts it. Unless
 * `now`, only once its time has come; a message moved later waits for the
 * job made for its new time. One whose author may no longer post in the
 * workspace is dropped with its row: it was theirs to send, not anyone's.
 * Null when there was nothing to post.
 */
export async function sendScheduledMessage(
  db: Database,
  id: string,
  options: { now?: boolean } = {},
): Promise<SentScheduled | null> {
  const sent = await db.transaction(async (tx) => {
    const due = options.now ? sql`true` : lte(scheduledMessages.sendAt, sql`now()`);
    const [claimed] = await tx
      .delete(scheduledMessages)
      .where(and(eq(scheduledMessages.id, id), due))
      .returning();
    if (!claimed) return null;

    const [member] = await tx
      .select({ role: workspaceMembers.role })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, claimed.workspaceId),
          eq(workspaceMembers.userId, claimed.authorId),
          memberNow(),
        ),
      )
      .limit(1);
    if (!member || !can(member.role as Role, 'message:create')) return null;

    // The id is made here, so the insert needs no read back.
    const messageId = randomUUID();
    await tx.insert(messages).values({
      id: messageId,
      workspaceId: claimed.workspaceId,
      channelId: claimed.channelId,
      authorId: claimed.authorId,
      body: claimed.body,
    });
    return {
      messageId,
      workspaceId: claimed.workspaceId,
      channelId: claimed.channelId,
      authorId: claimed.authorId,
    };
  });
  if (!sent) return null;

  // After the commit, so clients told of it can read it.
  await publishEvent(db, {
    type: 'message.created',
    workspaceId: sent.workspaceId,
    channelId: sent.channelId,
    messageId: sent.messageId,
    actorId: sent.authorId,
  });
  return sent;
}
