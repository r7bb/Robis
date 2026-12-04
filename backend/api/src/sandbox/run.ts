import {
  type Database,
  enqueue,
  removeExpiredSandboxes,
  SANDBOX_EVERY_MS,
  SANDBOX_JOB,
  scheduleRecurring,
} from '@robis/database';

type Log = {
  error: (fields: object, message: string) => void;
  info: (fields: object, message: string) => void;
};

/**
 * The sandbox job's handler: remove visitors' sandboxes past their time,
 * then queue the next look. Run by the API, whose role may delete what a
 * workspace holds. A failed pass is logged, not thrown: a retried job would
 * queue a second next look, and the chain would split in two.
 */
export function sandboxHandler(db: Database, log: Log) {
  return async () => {
    try {
      const removed = await removeExpiredSandboxes(db, new Date(), (userId, error) =>
        log.error({ err: error, userId }, 'sandboxes: one could not be removed; tried again later'),
      );
      if (removed > 0) log.info({ removed }, 'sandboxes: removed those past their time');
    } catch (error) {
      log.error({ err: error }, 'sandboxes: a pass failed; trying again at the next');
    }
    await enqueue(db, SANDBOX_JOB, {}, { delayMs: SANDBOX_EVERY_MS });
  };
}

/** One chain of looks, however often the API restarts. */
export async function scheduleSandboxRemoval(db: Database) {
  await scheduleRecurring(db, [{ kind: SANDBOX_JOB, delayMs: SANDBOX_EVERY_MS }]);
}
