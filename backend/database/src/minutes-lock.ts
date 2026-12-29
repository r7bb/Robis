import { eq } from 'drizzle-orm';
import { pgErrorCode } from './errors.ts';
import type { Executor } from './index.ts';
import { minutes } from './schema.ts';

/**
 * Approved minutes are read only (O5). The database holds the line: a
 * trigger on `document_updates` (migration 0236) refuses any stored edit
 * to an approved minutes document with this SQLSTATE, whoever writes it.
 * This names that refusal for the code above it, and lets the gateway and
 * the API ask first, so they can say so before anyone types.
 */

/** The trigger's SQLSTATE: an edit refused because the minutes are approved. */
export const MINUTES_LOCKED = 'RM001';

/** A stored edit refused: the document is approved minutes. */
export class MinutesLockedError extends Error {
  constructor(readonly documentId: string) {
    super('Approved minutes are read only: a correcting motion changes them');
    this.name = 'MinutesLockedError';
  }
}

/** Whether an error is that refusal, as the trigger raised it or as named here. */
export function isMinutesLocked(error: unknown): boolean {
  return error instanceof MinutesLockedError || pgErrorCode(error) === MINUTES_LOCKED;
}

/** Whether a document is approved minutes, and so read only. */
export async function minutesLocked(db: Executor, documentId: string): Promise<boolean> {
  const [row] = await db
    .select({ state: minutes.state })
    .from(minutes)
    .where(eq(minutes.documentId, documentId));
  return row?.state === 'approved';
}
