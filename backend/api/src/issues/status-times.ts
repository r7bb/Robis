import { auditEvents, type Database } from '@robis/database';
import { ISSUE_STATUSES, type IssueStatus } from '@robis/shared';
import { and, desc, eq } from 'drizzle-orm';

/**
 * Where an issue has spent its time: since when it has been in its status,
 * and how long it spent in each status before that. Both come from the
 * `issue.status_changed` moves the audit trail already keeps; nothing is
 * stored. The stretch it is in now is left to the reader, who knows the
 * clock and may have moved the issue since.
 */

/** Enough moves for any issue worked by people; past this, the oldest are not read. */
const STATUS_MOVES_READ_MAX = 500;

type StatusMove = { at: Date; from: string | null; to: string | null };
export type StatusTime = { status: IssueStatus; ms: number };

const KNOWN: ReadonlySet<string> = new Set(ISSUE_STATUSES);

function knownStatus(value: string | null): value is IssueStatus {
  return value !== null && KNOWN.has(value);
}

/**
 * Time spent in each status before the last move, oldest moves first. Each
 * stretch ends at a move and belongs to the status that move left. The
 * first starts when the issue was filed, unless `fromFiling` is false (the
 * oldest moves were not read, so the start is unknown). A move naming no
 * known status, or a clock running backwards, costs that stretch only.
 * Statuses in board order; none spent no time.
 */
export function finishedStatusTimes(
  filedAt: Date,
  moves: readonly StatusMove[],
  fromFiling = true,
): StatusTime[] {
  const spent = new Map<IssueStatus, number>();
  moves.forEach((move, index) => {
    const start = index === 0 ? (fromFiling ? filedAt : null) : moves[index - 1]?.at;
    if (!start || !knownStatus(move.from)) return;
    const ms = move.at.getTime() - start.getTime();
    if (ms > 0) spent.set(move.from, (spent.get(move.from) ?? 0) + ms);
  });
  return ISSUE_STATUSES.flatMap((status) => {
    const ms = spent.get(status);
    return ms ? [{ status, ms }] : [];
  });
}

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
