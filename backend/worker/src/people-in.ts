import { type Database, memberNow, users, workspaceMembers } from '@robis/database';
import { and, eq, inArray } from 'drizzle-orm';

/**
 * Of these users, the people (not agents) still in the workspace: only
 * people are told things, as an agent has no inbox to read.
 */
export async function peopleIn(db: Database, workspaceId: string, userIds: readonly string[]) {
  if (userIds.length === 0) return [];
  const rows = await db
    .select({ id: users.id })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.userId, [...new Set(userIds)]),
        memberNow(),
        eq(users.kind, 'human'),
      ),
    );
  return rows.map((row) => row.id);
}
