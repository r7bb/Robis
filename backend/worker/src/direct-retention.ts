import { type Database, pruneDirectMessages } from '@robis/database';
import { log } from '@robis/telemetry/log';
import type { JobHandler } from './runner.ts';

/** The job that deletes direct messages past their workspace's retention period. */
export const DIRECT_RETENTION_JOB = 'direct.retention';

/**
 * Hourly: every direct message older than its workspace's retention
 * period goes, pictures queued for removal, and expired download links
 * with them. Idempotent: a second run finds nothing left to delete. The
 * log says how many, never whose or what.
 */
export function directRetentionHandler(): JobHandler {
  return async (_payload, { db }: { db: Database }) => {
    const deleted = await pruneDirectMessages(db);
    if (deleted > 0) log.info(`direct retention: deleted ${deleted} messages`);
  };
}
