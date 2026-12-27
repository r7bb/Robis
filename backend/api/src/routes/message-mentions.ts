import { type Database, notify } from '@robis/database';
import { plainWords } from '@robis/shared';
import { mentionedMembers } from '../mentioned.ts';

/**
 * Mentions in chat: each @username in a message tells that member, as a
 * mention in an issue comment or on the feed does, with the same settings,
 * mail and push, leading to the message in its room. Once per message: an
 * edit tells only whoever it newly names (the notification's own "never
 * twice" key). Words sent to several rooms at once tell each person once,
 * at the first room, saying how many more rooms they went to.
 */

/** How much of the words a notification carries. */
const EXCERPT_LENGTH = 140;

/** The room a mention was in, and how many more the same words went to. */
export function mentionPlace(channelName: string, alsoIn: number): string {
  const room = `#${channelName}`;
  if (alsoIn <= 0) return room;
  return `${room} and ${alsoIn} more ${alsoIn === 1 ? 'room' : 'rooms'}`;
}

export async function notifyMessageMentions(
  db: Database,
  input: {
    workspaceId: string;
    actorId: string;
    channelId: string;
    channelName: string;
    messageId: string;
    text: string;
    /** For words sent to several rooms at once: how many rooms besides this one. */
    alsoIn?: number;
  },
): Promise<void> {
  const mentioned = await mentionedMembers(db, input.workspaceId, input.text, input.actorId, {
    formatted: true,
  });
  if (mentioned.length === 0) return;
  await notify(
    db,
    mentioned.map((member) => ({
      userId: member.id,
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      kind: 'mention',
      entityType: 'message',
      entityId: input.messageId,
      dedupeKey: `mention:message:${input.messageId}`,
      payload: {
        channelId: input.channelId,
        messageId: input.messageId,
        title: mentionPlace(input.channelName, input.alsoIn ?? 0),
        // As it reads, without the `**` of its formatting.
        excerpt: plainWords(input.text).slice(0, EXCERPT_LENGTH),
      },
    })),
  );
}

/**
 * Tell whoever a message names, without ever failing the message: it is
 * already stored and announced, so a failure here is logged, not returned
 * (a 500 would have the writer send it again, as a second message).
 */
export async function tellMentioned(
  db: Database,
  input: Parameters<typeof notifyMessageMentions>[1],
  log: { warn: (details: object, message: string) => void },
): Promise<void> {
  try {
    await notifyMessageMentions(db, input);
  } catch (error) {
    log.warn({ err: error, messageId: input.messageId }, 'chat mentions not sent');
  }
}
