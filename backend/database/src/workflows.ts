import { and, eq, lt, lte } from 'drizzle-orm';
import type { Executor } from './index.ts';
import { reviewChases, workflowProposals, workflowProviderCalls } from './schema.ts';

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

/** How long the stale review chaser keeps what it did. */
const REVIEW_CHASES_KEPT_MS = 30 * 86_400_000;

/** The stale review chaser's record past its thirty days. */
export async function pruneReviewChases(db: Executor, now: Date = new Date()): Promise<void> {
  await db
    .delete(reviewChases)
    .where(lt(reviewChases.createdAt, new Date(now.getTime() - REVIEW_CHASES_KEPT_MS)));
}

/** How long a workflow's count of language-model calls is kept. */
const PROVIDER_CALLS_KEPT_MS = 90 * 86_400_000;

/** Workflows' language-model calls past their ninety days. */
export async function pruneProviderCalls(db: Executor, now: Date = new Date()): Promise<void> {
  await db
    .delete(workflowProviderCalls)
    .where(lt(workflowProviderCalls.createdAt, new Date(now.getTime() - PROVIDER_CALLS_KEPT_MS)));
}
