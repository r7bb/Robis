import { type Database, type Executor, messages, publishEvent } from '@robis/database';
import { tellMentioned } from './message-mentions.ts';

/**
 * Posting a message's words to a room, shared by a single message and by
 * one sent to several rooms at once, so each copy is stored and announced
 * exactly as a message written in that room would be. Whoever the words
 * name is told once either way (see `announceBroadcast`).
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

type Log = { warn: (details: object, message: string) => void };

/** A stored message, as its room is told of it. */
type Announced = {
  workspaceId: string;
  actorId: string;
  channelId: string;
  messageId: string;
};

/**
 * Tells a room of a stored message, on the event its readers hear.
 *
 * The message is kept already: a hiccup here must not read as a failed
 * send, or the sender sends it again (to every room, for one sent to several).
 */
async function publishCreated(db: Database, input: Announced, log: Log): Promise<void> {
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
  input: Announced & { channelName: string; text: string },
  log: Log,
): Promise<void> {
  await publishCreated(db, input, log);
  await tellMentioned(db, input, log);
}

/**
 * Announces the same words stored in several rooms: each room hears of its
 * own copy, while whoever the words name is told once, at the first room,
 * with how many more rooms they went to, not once a room.
 */
export async function announceBroadcast(
  db: Database,
  input: {
    workspaceId: string;
    actorId: string;
    text: string;
    /** In the order the sender named them; never empty. */
    rooms: { channelId: string; channelName: string; messageId: string }[];
  },
  log: Log,
): Promise<void> {
  const { workspaceId, actorId, text, rooms } = input;
  for (const room of rooms) {
    await publishCreated(db, { workspaceId, actorId, ...room }, log);
  }
  const [first] = rooms;
  if (!first) return;
  await tellMentioned(db, { workspaceId, actorId, text, ...first, alsoIn: rooms.length - 1 }, log);
}
