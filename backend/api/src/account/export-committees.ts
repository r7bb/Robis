import {
  committeeMembers,
  committees,
  type Executor,
  memberNow,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { and, asc, eq, isNotNull, or } from 'drizzle-orm';

/** More than any one person sits on (40 committees a workspace); a bound all the same. */
const ROWS_MAX = 2_000;

/**
 * The board committees you sit on, in your own copy: each one's workspace,
 * its name, and whether you chair it or are a member, only in workspaces
 * you are in today. Who else sits on it is theirs, and stays out.
 */
export async function committeesOf(db: Executor, userId: string) {
  const rows = await db
    .select({
      workspace: workspaces.name,
      name: committees.name,
      chairId: committees.chairId,
      place: committeeMembers.userId,
    })
    .from(committees)
    .innerJoin(workspaces, eq(workspaces.id, committees.workspaceId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, committees.workspaceId),
        eq(workspaceMembers.userId, userId),
        memberNow(),
      ),
    )
    .leftJoin(
      committeeMembers,
      and(
        eq(committeeMembers.committeeId, committees.id),
        eq(committeeMembers.workspaceId, committees.workspaceId),
        eq(committeeMembers.userId, userId),
      ),
    )
    .where(or(eq(committees.chairId, userId), isNotNull(committeeMembers.userId)))
    .orderBy(asc(workspaces.name), asc(committees.createdAt), asc(committees.id))
    .limit(ROWS_MAX);
  return rows.map((row) => ({
    workspace: row.workspace,
    name: row.name,
    role: row.chairId === userId ? ('chair' as const) : ('member' as const),
  }));
}
