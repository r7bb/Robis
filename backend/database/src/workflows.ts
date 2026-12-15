import { and, eq, lte } from 'drizzle-orm';
import type { Executor } from './index.ts';
import { workflowProposals } from './schema.ts';

/**
 * Agent workflows' housekeeping, run by the worker: a proposal nobody
 * answered in its seven days lapses, and is counted as expired from then.
 * Returns how many lapsed.
 */
export async function expireProposals(db: Executor, now: Date = new Date()): Promise<number> {
  const lapsed = await db
    .update(workflowProposals)
    .set({ status: 'expired' })
    .where(and(eq(workflowProposals.status, 'pending'), lte(workflowProposals.expiresAt, now)))
    .returning({ id: workflowProposals.id });
  return lapsed.length;
}
