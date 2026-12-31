import { decisions, delegations, type Executor, seats } from '@robis/database';
import { decisionKey } from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';
import { decisionOpenToAll } from '../decisions/store.ts';

/**
 * The register of delegated authority in a workspace export: every
 * delegation, ended ones included, as stored, with its seat's name and its
 * decision's key beside the ids, in the order they were added. A decision
 * no longer open to every member is left out, as on the page.
 */
export async function delegationRows(db: Executor, workspaceId: string) {
  const rows = await db
    .select({ row: delegations, seatName: seats.name, decisionNumber: decisions.number })
    .from(delegations)
    .leftJoin(
      seats,
      and(eq(seats.id, delegations.seatId), eq(seats.workspaceId, delegations.workspaceId)),
    )
    .leftJoin(
      decisions,
      and(
        eq(decisions.id, delegations.decisionId),
        eq(decisions.workspaceId, delegations.workspaceId),
        decisionOpenToAll(),
      ),
    )
    .where(eq(delegations.workspaceId, workspaceId))
    .orderBy(asc(delegations.createdAt), asc(delegations.id));
  return {
    'delegations.jsonl': rows.map(({ row, seatName, decisionNumber }) => ({
      ...row,
      decisionId: decisionNumber === null ? null : row.decisionId,
      seatName,
      decisionKey: decisionNumber === null ? null : decisionKey(decisionNumber),
    })),
  };
}
