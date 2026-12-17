import { auditEvents, type Database } from '@robis/database';
import { and, desc, eq } from 'drizzle-orm';
import { finishedStatusTimes, type StatusMove, type StatusTime } from './status-stretches.ts';

/**
 * Where an issue has spent its time: since when it has been in its status,
 * and how long it spent in each status before that. Both come from the
 * `issue.status_changed` moves the audit trail already keeps; nothing is
 * stored. The stretch it is in now is left to the reader, who knows the
 * clock and may have moved the issue since.
 */

/** Enough moves for any issue worked by people; past this, the oldest are not read. */
const STATUS_MOVES_READ_MAX = 500;

function moveOf(row: { at: Date; payload: string | null }): StatusMove {
  try {
    const payload = JSON.parse(row.payload ?? '{}') as { from?: unknown; to?: unknown };
    const name = (value: unknown) => (typeof value === 'string' ? value : null);
    return { at: row.at, from: name(payload.from), to: name(payload.to) };
  } catch {
    // One row edited behind the application's back costs its stretch, not the page.
    return { at: row.at, from: null, to: null };
  }
}

/** Since when the issue has been in its status, and its earlier stretches. */
export async function statusHistory(
  db: Database,
  issue: { workspaceId: string; id: string; createdAt: Date },
): Promise<{ statusSince: Date; statusTimes: StatusTime[] }> {
  const rows = await db
    .select({ at: auditEvents.createdAt, payload: auditEvents.payload })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.workspaceId, issue.workspaceId),
        eq(auditEvents.entityId, issue.id),
        eq(auditEvents.eventType, 'issue.status_changed'),
      ),
    )
    .orderBy(desc(auditEvents.seq))
    .limit(STATUS_MOVES_READ_MAX);
  const moves = rows.map(moveOf).reverse();
  return {
    statusSince: moves.at(-1)?.at ?? issue.createdAt,
    statusTimes: finishedStatusTimes(issue.createdAt, moves, rows.length < STATUS_MOVES_READ_MAX),
  };
}
