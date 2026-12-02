import { type Database, notify, users, workspaceMembers } from '@robis/database';
import { parseMentions, resolveMentions } from '@robis/shared';
import { and, eq, inArray } from 'drizzle-orm';

/**
 * Mentions on the feed: each @username in a post or in a comment on one
 * tells that member, as a mention in an issue comment does, with the same
 * settings, mail and push. Only members of the workspace, never the one
 * who wrote it, and once per post or comment: an edit tells only whoever
 * it newly mentions (the notification's own "never twice" key).
 */

/** How much of the words a notification carries. */
const EXCERPT_LENGTH = 140;

export async function notifyFeedMentions(
  db: Database,
  input: {
    workspaceId: string;
    actorId: string;
    postId: string;
    /** Set for a comment on the post; the post itself otherwise. */
    commentId?: string;
    text: string;
  },
): Promise<void> {
  const handles = parseMentions(input.text);
  if (handles.length === 0) return;
  // Only the members a handle could mean, not the whole member list.
  const members = await db
    .select({ id: users.id, username: users.username })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(eq(workspaceMembers.workspaceId, input.workspaceId), inArray(users.username, handles)),
    );
  const mentioned = resolveMentions(input.text, members).filter((m) => m.id !== input.actorId);
  if (mentioned.length === 0) return;
  const place = input.commentId ? 'a comment on a post' : 'a post';
  const key = input.commentId ? `post_comment:${input.commentId}` : `post:${input.postId}`;
  await notify(
    db,
    mentioned.map((member) => ({
      userId: member.id,
      workspaceId: input.workspaceId,
      actorId: input.actorId,
      kind: 'mention',
      entityType: input.commentId ? 'post_comment' : 'post',
      entityId: input.commentId ?? input.postId,
      dedupeKey: `mention:${key}`,
      payload: {
        postId: input.postId,
        title: place,
        excerpt: input.text.slice(0, EXCERPT_LENGTH),
      },
    })),
  );
}
