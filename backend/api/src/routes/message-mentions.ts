import { type Database, notify } from '@robis/database';
import { mentionedMembers } from '../mentioned.ts';

/**
 * Mentions in chat: each @username in a message tells that member, as a
 * mention in an issue comment or on the feed does, with the same settings,
 * mail and push, leading to the message in its room. Once per message: an
 * edit tells only whoever it newly names (the notification's own "never
 * twice" key).
 */

/** How much of the words a notification carries. */
const EXCERPT_LENGTH = 140;

export async function notifyMessageMentions(
  db: Database,
  input: {
    workspaceId: string;
    actorId: string;
    channelId: string;
    channelName: string;
    messageId: string;
    text: string;
  },
): Promise<void> {
  const mentioned = await mentionedMembers(db, input.workspaceId, input.text, input.actorId);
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
        title: `#${input.channelName}`,
        excerpt: input.text.slice(0, EXCERPT_LENGTH),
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
