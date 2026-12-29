import {
  BOARD_SNAPSHOT_REBUILD_JOB,
  BOARD_SNAPSHOTS_JOB,
  type BoardSnapshotRebuildJob,
  buildDailySnapshots,
  type Database,
  rebuildBoardSnapshots,
} from '@robis/database';
import { log } from '@robis/telemetry/log';

export { BOARD_SNAPSHOT_REBUILD_JOB, BOARD_SNAPSHOTS_JOB };

/** How often the scan looks for boards without yesterday's snapshot. */
export const BOARD_SNAPSHOTS_INTERVAL_MS = 6 * 60 * 60 * 1000;

const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

/**
 * Rewind's snapshots (R3): yesterday's for every board that changed since
 * its last one, and a marker for every board that did not. A stretch of the trail that does not verify gets no
 * snapshot, and is logged: Rewind then replays the board from the start
 * and says it could not verify.
 */
export async function runBoardSnapshots(_payload: unknown, { db }: { db: Database }) {
  const counts = await buildDailySnapshots(db);
  if (counts.unverified > 0) {
    log.warn(`board snapshots: ${counts.unverified} boards' trail did not verify; none built`);
  }
  if (counts.built > 0) log.info(`board snapshots: ${counts.built} built`);
}

/** One board's snapshots that fail their checks built again, on demand; the rest kept. */
export async function runBoardSnapshotRebuild(payload: unknown, { db }: { db: Database }) {
  const job = (payload ?? {}) as Partial<BoardSnapshotRebuildJob>;
  if (!isId(job.workspaceId) || !isId(job.boardId)) return;
  const counts = await rebuildBoardSnapshots(db, {
    workspaceId: job.workspaceId,
    boardId: job.boardId,
  });
  if (counts.unverified > 0) {
    log.warn(
      `board snapshots: board ${job.boardId}'s trail did not verify for ${counts.unverified} days; none built for them`,
    );
  }
}
