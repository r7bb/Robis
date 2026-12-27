import { type Database, scanCharterChanges } from '@robis/database';
import { log } from '@robis/telemetry/log';

/** The job that asks a team to agree again once its charter's words change (D4). */
export const CHARTER_CHANGES_JOB = 'charters.changes';

/**
 * How often the scan looks. A change is told once its charter has been
 * quiet for CHARTER_QUIET_MS, so within that and this of the last edit.
 */
export const CHARTER_CHANGES_INTERVAL_MS = 2 * 60_000;

/**
 * Ask the team again about each charter whose words changed and have
 * been quiet since: once per change, however long the typing went on.
 * One charter that fails is logged and read again on the next pass.
 */
export async function runCharterChangesScan(db: Database, now: Date = new Date()) {
  return scanCharterChanges(db, now, (error, workspaceId) => {
    log.error('charters.changes: one charter failed; the rest go on', {
      err: error,
      workspaceId,
    });
  });
}
