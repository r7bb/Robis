import { type Database, users, workspaceMembers } from '@robis/database';
import { parseMentions, resolveMentions } from '@robis/shared';
import { and, eq, inArray } from 'drizzle-orm';

/**
 * The members an @username in some words means: only members of the
 * workspace, never the one who wrote them, each once. Shared by every place
 * a mention tells someone (the feed, chat).
 */
export async function mentionedMembers(
  db: Database,
  workspaceId: string,
  text: string,
  authorId: string,
  /** At most this many handles are read, the first ones written; all when left out. */
  max?: number,
): Promise<{ id: string; username: string }[]> {
  const handles = parseMentions(text).slice(0, max);
  if (handles.length === 0) return [];
  // Only the members a handle could mean, not the whole member list.
  const members = await db
    .select({ id: users.id, username: users.username })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), inArray(users.username, handles)));
  return resolveMentions(text, members).filter((member) => member.id !== authorId);
}
