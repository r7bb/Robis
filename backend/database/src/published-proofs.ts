import { and, eq, isNull } from 'drizzle-orm';
import type { Executor } from './index.ts';
import { publishedProofs } from './schema.ts';
import { holdLock } from './xact-lock.ts';

/**
 * Hold one person's pages in one workspace still for the rest of the
 * transaction: a publish and a leave take it in turn, so a page published
 * while its owner leaves is never left up.
 */
export function holdProofs(tx: Executor, workspaceId: string, userId: string): Promise<void> {
  return holdLock(tx, `published_proofs:${workspaceId}:${userId}`);
}

/**
 * Take one person's live proof of work page in one workspace down, when
 * they leave it or are removed. It keeps a tombstone (no summary, no
 * signature), so its address answers 410 Gone. How many went.
 */
export async function takeDownProofs(
  tx: Executor,
  userId: string,
  workspaceId: string,
  now: Date = new Date(),
): Promise<number> {
  await holdProofs(tx, workspaceId, userId);
  const gone = await tx
    .update(publishedProofs)
    .set({ summary: null, signature: null, unpublishedAt: now })
    .where(
      and(
        eq(publishedProofs.workspaceId, workspaceId),
        eq(publishedProofs.userId, userId),
        isNull(publishedProofs.unpublishedAt),
      ),
    )
    .returning({ id: publishedProofs.id });
  return gone.length;
}

/**
 * Every page a person ever published, tombstones too, deleted outright when
 * their account is deleted: each named them, and nothing should say an
 * address was theirs once they are gone.
 */
export async function deleteProofsOf(tx: Executor, userId: string): Promise<void> {
  await tx.delete(publishedProofs).where(eq(publishedProofs.userId, userId));
}
