import { type Database, notify } from '@robis/database';
import { SPACE_MENTIONS_MAX } from '@robis/shared';
import { mentionedMembers } from '../mentioned.ts';

/** How much of the question a notification quotes. */
const EXCERPT_LENGTH = 140;

/**
 * Mentions in a new thread: each @username in its words tells that member,
 * as a mention in a reply does, with the same settings, mail and push, and
 * leading to the thread. Members only, never its writer, the first few
 * named at most, and once per thread.
 */
export async function notifyThreadMentions(
  db: Database,
  input: { workspaceId: string; actorId: string; threadId: string; title: string; body: string },
): Promise<void> {
  const mentioned = await mentionedMembers(
    db,
    input.workspaceId,
    input.body,
    input.actorId,
    SPACE_MENTIONS_MAX,
  );
  if (mentioned.length === 0) return;
  await notify(
    db,
    mentioned.map((member) => ({
      userId: member.id,
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      kind: 'mention',
      entityType: 'space_thread',
      entityId: input.threadId,
      dedupeKey: `mention:space_thread:${input.threadId}`,
      payload: {
        threadId: input.threadId,
        title: input.title,
        // By character, so an emoji is never cut in half.
        excerpt: Array.from(input.body).slice(0, EXCERPT_LENGTH).join(''),
      },
    })),
  );
}
