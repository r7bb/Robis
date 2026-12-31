import { type Executor, resolutionSeats, resolutions } from '@robis/database';
import { asc, eq } from 'drizzle-orm';

/**
 * Written resolutions in a workspace export (organization mode): each
 * resolution, and each fixed seat's answer or declared interest with who
 * gave it, as every member reads them in the app. A resolution names the
 * decision it became only where the export holds that decision.
 */
export async function resolutionRows(
  db: Executor,
  workspaceId: string,
  decisionIds: ReadonlySet<string>,
) {
  const [list, answers] = await Promise.all([
    db
      .select()
      .from(resolutions)
      .where(eq(resolutions.workspaceId, workspaceId))
      .orderBy(asc(resolutions.createdAt), asc(resolutions.id)),
    db
      .select()
      .from(resolutionSeats)
      .where(eq(resolutionSeats.workspaceId, workspaceId))
      .orderBy(asc(resolutionSeats.resolutionId), asc(resolutionSeats.seatId)),
  ]);
  return {
    'resolutions.jsonl': list.map((row) => ({
      ...row,
      decisionId: row.decisionId && decisionIds.has(row.decisionId) ? row.decisionId : null,
    })),
    'resolution-seats.jsonl': answers,
  };
}
