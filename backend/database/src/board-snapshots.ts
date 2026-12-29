import { createHmac, timingSafeEqual } from 'node:crypto';
import type { BoardReplay } from '@robis/shared';
import { and, desc, eq, lte, sql } from 'drizzle-orm';
import { eventHashHolds, verifyAuditRange } from './audit.ts';
import { auditKeyring } from './audit-keys.ts';
import { boardEventsBetween, eventAt, replayBoardFrom } from './board-rewind.ts';
import type { Executor } from './index.ts';
import { enqueue } from './queue.ts';
import { auditEvents, boardSnapshots, jobs, projects } from './schema.ts';

/**
 * Daily snapshots of each board (Rewind, R3): the board replayed up to the
 * end of a day (UTC), so a rewind replays forward from the nearest one
 * rather than from the first event. A cache, never trusted over the chain:
 *
 * - One is written only once the stretch of the chain it was built from
 *   verifies, from the snapshot before it (or the first event) on.
 * - It is signed with the audit key, over its board, day, the event it was
 *   built up to and that event's hash, and its payload.
 * - Before one is used, its signature is checked, and the event it was
 *   built up to must still carry that hash and still hash to it. One that
 *   fails is passed over, and the board replayed from the start.
 *
 * Built by the worker (`BOARD_SNAPSHOTS_JOB`), for yesterday, for each
 * board that changed since its last one. A rewind that meets one failing
 * its checks asks for the board's to be thrown away and built again from
 * the first event (`BOARD_SNAPSHOT_REBUILD_JOB`): rebuilt on demand.
 */

/** The job that builds yesterday's snapshot for every board that changed. */
export const BOARD_SNAPSHOTS_JOB = 'rewind.snapshots';

/** The job that throws one board's snapshots away and builds again from its first event. */
export const BOARD_SNAPSHOT_REBUILD_JOB = 'rewind.snapshot_rebuild';

export type BoardSnapshotRebuildJob = { workspaceId: string; boardId: string };

const DAY_MS = 86_400_000;

/** A value as JSON with its keys in order, so the same payload always signs the same. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

type Signed = {
  workspaceId: string;
  boardId: string;
  day: string;
  builtFromSeq: number;
  builtFromHash: string;
  payload: BoardReplay;
};

function macOf(keyId: string, fields: Signed): string | null {
  const secret = auditKeyring().keys.get(keyId);
  if (!secret) return null;
  const text = [
    'board-snapshot',
    fields.workspaceId,
    fields.boardId,
    fields.day,
    String(fields.builtFromSeq),
    fields.builtFromHash,
    canonical(fields.payload),
  ].join('\x1f');
  return createHmac('sha256', secret).update(text, 'utf8').digest('hex');
}

function sameMac(expected: string | null, stored: string): boolean {
  if (!expected) return false;
  const left = Buffer.from(expected, 'utf8');
  const right = Buffer.from(stored, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

/** How a rewind began: from no snapshot, a trusted one, or past one that failed its checks. */
export type SnapshotUse = 'none' | 'used' | 'rejected';

export type TrustedSnapshot = { day: string; builtFromSeq: number; replay: BoardReplay };

/** Whether the event a snapshot was built up to is there still, unchanged. */
async function builtFromHolds(db: Executor, workspaceId: string, seq: number, hash: string) {
  if (seq === 0) return hash === '';
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(and(eq(auditEvents.workspaceId, workspaceId), eq(auditEvents.seq, seq)));
  return event !== undefined && event.hash === hash && eventHashHolds(event);
}

/**
 * The board's newest snapshot built up to `throughSeq` or before, if its
 * checks hold; `before` keeps to one from an earlier day.
 */
export async function nearestSnapshot(
  db: Executor,
  input: { workspaceId: string; boardId: string; throughSeq: number; before?: string },
): Promise<{ snapshot: TrustedSnapshot | null; use: SnapshotUse }> {
  const [row] = await db
    .select()
    .from(boardSnapshots)
    .where(
      and(
        eq(boardSnapshots.workspaceId, input.workspaceId),
        eq(boardSnapshots.boardId, input.boardId),
        lte(boardSnapshots.builtFromSeq, input.throughSeq),
        input.before ? sql`${boardSnapshots.day} < ${input.before}` : undefined,
      ),
    )
    .orderBy(desc(boardSnapshots.builtFromSeq), desc(boardSnapshots.day))
    .limit(1);
  if (!row) return { snapshot: null, use: 'none' };
  const signedOk = sameMac(macOf(row.keyId, row), row.mac);
  const holds =
    signedOk && (await builtFromHolds(db, row.workspaceId, row.builtFromSeq, row.builtFromHash));
  if (!holds || row.payload.boardId !== row.boardId) return { snapshot: null, use: 'rejected' };
  return {
    snapshot: { day: row.day, builtFromSeq: row.builtFromSeq, replay: row.payload },
    use: 'used',
  };
}

/** What building one snapshot came to. */
export type SnapshotOutcome = 'built' | 'unchanged' | 'unverified';

/** The first moment of the day after `day` (UTC). */
const endOfDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS);

/**
 * Build one board's snapshot for the end of `day`, from its last trusted
 * snapshot before that day (or its first event), once the stretch of the
 * chain in between verifies. Nothing is written when the board had no
 * events since, or when that stretch does not verify.
 */
export async function buildBoardSnapshot(
  db: Executor,
  input: { workspaceId: string; boardId: string; day: string },
): Promise<SnapshotOutcome> {
  const { workspaceId, boardId, day } = input;
  // The last event of the day: up to, not including, the next day's first moment.
  const end = await eventAt(db, workspaceId, new Date(endOfDay(day).getTime() - 1));
  const through = end ?? { seq: 0, hash: '' };
  const { snapshot: prior } = await nearestSnapshot(db, {
    workspaceId,
    boardId,
    throughSeq: through.seq,
    before: day,
  });
  const afterSeq = prior?.builtFromSeq ?? 0;
  const fresh = await boardEventsBetween(db, {
    workspaceId,
    boardId,
    afterSeq,
    throughSeq: through.seq,
  });
  if (fresh === 0) return 'unchanged';

  const verified = await verifyAuditRange(db, workspaceId, {
    fromSeq: afterSeq + 1,
    toSeq: through.seq,
    toHash: through.hash,
  });
  if (!verified.ok) return 'unverified';

  const payload = await replayBoardFrom(db, {
    workspaceId,
    boardId,
    from: prior?.replay ?? null,
    throughSeq: through.seq,
  });
  const keyId = auditKeyring().currentId;
  const signed: Signed = {
    workspaceId,
    boardId,
    day,
    builtFromSeq: through.seq,
    builtFromHash: through.hash,
    payload,
  };
  const values = { ...signed, keyId, mac: macOf(keyId, signed)!, builtAt: new Date() };
  await db
    .insert(boardSnapshots)
    .values(values)
    .onConflictDoUpdate({ target: [boardSnapshots.boardId, boardSnapshots.day], set: values });
  return 'built';
}

/** Yesterday, as a UTC day. */
const yesterdayOf = (now: Date) => new Date(now.getTime() - DAY_MS).toISOString().slice(0, 10);

/**
 * Yesterday's snapshot for every board that has none yet: built where the
 * board changed since its last one. Returns how each went, counted.
 */
export async function buildDailySnapshots(
  db: Executor,
  now = new Date(),
): Promise<Record<SnapshotOutcome, number>> {
  const day = yesterdayOf(now);
  const boards = await db
    .select({ id: projects.id, workspaceId: projects.workspaceId })
    .from(projects)
    // Named with the table: a one-table select would write the column bare.
    .where(
      sql`not exists (
        select 1 from board_snapshots bs_
         where bs_.workspace_id = ${projects}.workspace_id
           and bs_.board_id = ${projects}.id and bs_.day = ${day})`,
    )
    .orderBy(projects.workspaceId, projects.id);
  const counts: Record<SnapshotOutcome, number> = { built: 0, unchanged: 0, unverified: 0 };
  for (const board of boards) {
    const outcome = await buildBoardSnapshot(db, {
      workspaceId: board.workspaceId,
      boardId: board.id,
      day,
    });
    counts[outcome] += 1;
  }
  return counts;
}

/** Throw one board's snapshots away and build yesterday's again from its first event. */
export async function rebuildBoardSnapshots(
  db: Executor,
  input: { workspaceId: string; boardId: string },
  now = new Date(),
): Promise<SnapshotOutcome> {
  await db
    .delete(boardSnapshots)
    .where(
      and(
        eq(boardSnapshots.workspaceId, input.workspaceId),
        eq(boardSnapshots.boardId, input.boardId),
      ),
    );
  return buildBoardSnapshot(db, { ...input, day: yesterdayOf(now) });
}

/**
 * Ask the worker to rebuild one board's snapshots, unless that is asked
 * already and waiting: a busy board read many times asks once.
 */
export async function askSnapshotRebuild(db: Executor, job: BoardSnapshotRebuildJob) {
  const payload = JSON.stringify({ workspaceId: job.workspaceId, boardId: job.boardId });
  const [waiting] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        eq(jobs.kind, BOARD_SNAPSHOT_REBUILD_JOB),
        eq(jobs.status, 'pending'),
        eq(jobs.payload, payload),
      ),
    )
    .limit(1);
  if (!waiting) await enqueue(db, BOARD_SNAPSHOT_REBUILD_JOB, JSON.parse(payload));
}
