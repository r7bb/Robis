import { minutesReadOnly } from '@robis/shared';
import { eq, sql } from 'drizzle-orm';
import { pgErrorCode } from './errors.ts';
import type { Executor } from './index.ts';
import { minutes } from './schema.ts';

/**
 * Submitted and approved minutes are read only (O5). The database holds
 * the line: triggers (migrations 0237 and 0239) refuse a stored edit to
 * their document, a change to its snapshot or title, a change to its
 * update log, and a change to approved minutes or any kept version,
 * whoever writes it. Two transaction-local settings let the two writers
 * that must through: a motion settling the minutes (its correction is
 * written into the document, the row and a new version), and compaction,
 * which folds the update log into the snapshot without changing the words.
 * A cascade from a deletion the database itself makes (a workspace going)
 * passes too. This names the refusals for the code above it, and lets the
 * gateway and the API ask first, so they can say so before anyone types.
 */

/** The triggers' SQLSTATE for approved minutes. */
export const MINUTES_LOCKED = 'RM001';
/** The triggers' SQLSTATE for submitted minutes, frozen while they wait for a motion. */
export const MINUTES_SUBMITTED_LOCKED = 'RM002';

/** Postgres `deadlock_detected`: the transaction was rolled back and may be tried again. */
export const DEADLOCK_DETECTED = '40P01';

/** A stored edit refused: the document is submitted or approved minutes. */
export class MinutesLockedError extends Error {
  constructor(
    readonly documentId: string,
    readonly state: 'submitted' | 'approved' = 'approved',
  ) {
    super(
      state === 'approved'
        ? 'Approved minutes are read only: a correcting motion changes them'
        : 'Submitted minutes are read only: the chair may take them back to draft',
    );
    this.name = 'MinutesLockedError';
  }
}

/** Which refusal an error is: approved, submitted, or neither. */
export function minutesLockOf(error: unknown): 'approved' | 'submitted' | null {
  if (error instanceof MinutesLockedError) return error.state;
  const code = pgErrorCode(error);
  if (code === MINUTES_LOCKED) return 'approved';
  if (code === MINUTES_SUBMITTED_LOCKED) return 'submitted';
  return null;
}

/** Whether an error is that refusal, as a trigger raised it or as named here. */
export function isMinutesLocked(error: unknown): boolean {
  return minutesLockOf(error) !== null;
}

/** Whether a document is submitted or approved minutes, and so read only. */
export async function minutesLocked(db: Executor, documentId: string): Promise<boolean> {
  const [row] = await db
    .select({ state: minutes.state })
    .from(minutes)
    .where(eq(minutes.documentId, documentId));
  return minutesReadOnly(row?.state);
}

/**
 * Let this transaction, and only it, write these minutes past the lock:
 * the motion that approves or corrects them. Ends with the transaction.
 */
export async function settlingMinutes(tx: Executor, minutesId: string): Promise<void> {
  await tx.execute(sql`select set_config('robis.minutes_settling', ${minutesId}, true)`);
}

/**
 * Let this transaction fold update logs into snapshots past the lock:
 * compaction, which keeps the words as they are. Ends with the transaction.
 */
export async function compactingDocuments(tx: Executor): Promise<void> {
  await tx.execute(sql`select set_config('robis.compacting', 'on', true)`);
}
