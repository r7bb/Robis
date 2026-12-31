import {
  delegations,
  type Executor,
  memberNow,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { and, asc, eq } from 'drizzle-orm';

/** More than the register of every workspace one person is in names them; a bound all the same. */
const ROWS_MAX = 2_000;

/**
 * The delegations made to you by name, in your own copy: each one's
 * workspace, what is delegated, its limit and its days, only in workspaces
 * you are in today. A delegation to a seat is the seat's, in the
 * workspace's export.
 */
export async function delegationsToYou(db: Executor, userId: string) {
  return db
    .select({
      workspace: workspaces.name,
      what: delegations.what,
      limit: delegations.limitText,
      mayPassOn: delegations.mayPassOn,
      startsOn: delegations.startsOn,
      endsOn: delegations.endsOn,
      endedOn: delegations.endedOn,
    })
    .from(delegations)
    .innerJoin(workspaces, eq(workspaces.id, delegations.workspaceId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, delegations.workspaceId),
        eq(workspaceMembers.userId, userId),
        memberNow(),
      ),
    )
    .where(eq(delegations.personId, userId))
    .orderBy(asc(workspaces.name), asc(delegations.startsOn), asc(delegations.id))
    .limit(ROWS_MAX);
}
