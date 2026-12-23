import { type Database, type Executor, messages, publishEvent } from '@robis/database';
import { tellMentioned } from './message-mentions.ts';

/**
 * Posting a message's words to a room, shared by a single message and by
 * one sent to several rooms at once, so each copy is stored, announced and
 * tells whoever it names exactly as a message written in that room would be.
 */

/** Stores one message's words in a room; inside the caller's transaction when given one. */
export async function storeMessage(
  db: Executor,
  input: {
    workspaceId: string;
    channelId: string;
    authorId: string;
    body: string;
    replyToId?: string | null;
  },
) {
  const [created] = await db
    .insert(messages)
    .values({ ...input, replyToId: input.replyToId ?? null })
    .returning();
  return created!;
}

/**
 * Announces a stored message to its room and tells whoever it names.
 *
 * Only after the insert commits: fanning out first would tell clients to
 * fetch a message that is not yet readable. Mentions never fail the
 * message (see `tellMentioned`).
 */
export async function announceMessage(
  db: Database,
  input: {
    workspaceId: string;
    actorId: string;
    channelId: string;
    channelName: string;
    messageId: string;
    text: string;
  },
  log: { warn: (details: object, message: string) => void },
): Promise<void> {
  // The message is kept already: a hiccup here must not read as a failed
  // send, or the sender sends it again (to every room, for one sent to several).
  try {
    await publishEvent(db, {
      type: 'message.created',
      workspaceId: input.workspaceId,
      channelId: input.channelId,
      messageId: input.messageId,
      actorId: input.actorId,
    });
  } catch (error) {
    log.warn({ err: error, messageId: input.messageId }, 'chat message event not sent');
  }
  await tellMentioned(db, input, log);
}
