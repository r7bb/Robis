import { type Executor, memberNow, risks, workspaceMembers, workspaces } from '@robis/database';
import { riskKey } from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';

/** More than any one person owns; a bound all the same. */
const ROWS_MAX = 2_000;

/**
 * The risks a person owns, in their own copy: each one's workspace, key,
 * title and status, only in workspaces they are in today. The rest of a
 * risk is the workspace's, in its export.
 */
export async function risksOwnedBy(db: Executor, userId: string) {
  const rows = await db
    .select({
      workspace: workspaces.name,
      number: risks.number,
      title: risks.title,
      status: risks.status,
    })
    .from(risks)
    .innerJoin(workspaces, eq(workspaces.id, risks.workspaceId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, risks.workspaceId),
        eq(workspaceMembers.userId, userId),
        memberNow(),
      ),
    )
    .where(eq(risks.ownerId, userId))
    .orderBy(asc(workspaces.name), asc(risks.number))
    .limit(ROWS_MAX);
  return rows.map(({ number, ...row }) => ({ ...row, key: riskKey(number) }));
}
