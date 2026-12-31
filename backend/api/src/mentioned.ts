import { type Database, memberNow, users, workspaceMembers } from '@robis/database';
import { parseMentions, parseMessageMentions, resolveHandles } from '@robis/shared';
import { and, eq, inArray } from 'drizzle-orm';

/**
 * The members an @username in some words means: only members of the
 * workspace, never the one who wrote them, each once. Shared by every place
 * a mention tells someone (the feed, chat). Words that carry formatting
 * (chat) name only where the name shows: not in code, a fence, an address
 * or a link's words (`parseMessageMentions`).
 */
export async function mentionedMembers(
  db: Database,
  workspaceId: string,
  text: string,
  authorId: string,
  { formatted = false }: { formatted?: boolean } = {},
): Promise<{ id: string; username: string }[]> {
  const handles = formatted ? parseMessageMentions(text) : parseMentions(text);
  if (handles.length === 0) return [];
  // Only the members a handle could mean, not the whole member list.
  const members = await db
    .select({ id: users.id, username: users.username })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        memberNow(),
        inArray(users.username, handles),
      ),
    );
  return resolveHandles(handles, members).filter((member) => member.id !== authorId);
}
