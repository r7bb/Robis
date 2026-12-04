import { and, asc, count, eq, gt, isNotNull, lte, sql } from 'drizzle-orm';
import type { Database, Executor, Tx } from './index.ts';
import { sessions, users, workspaces } from './schema.ts';
import { removeWorkspace } from './workspace-removal.ts';

/**
 * Visitors' sandboxes: accounts made in one click to try Robis, each with
 * only its own demo workspace, removed with everything in it once its time
 * is up. Removed by the API, which may delete what a workspace holds; the
 * worker's role may not, and has no need to.
 */

/** The job that removes sandboxes past their time, run by the API. */
export const SANDBOX_JOB = 'sandboxes.remove';
/** How often it looks. */
export const SANDBOX_EVERY_MS = 15 * 60_000;
/** Sandboxes removed in one pass at most, so one pass stays short. */
const BATCH = 50;

/**
 * The domain every sandbox's address is in. `.invalid` is reserved (RFC
 * 2606): no mail to it can be delivered, and the mailer drops it unsent.
 */
export const SANDBOX_EMAIL_DOMAIN = 'sandbox.invalid';

/** Sandboxes alive now: the cap on how many may exist at once counts these. */
export async function liveSandboxes(db: Executor, now: Date = new Date()): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(users)
    .where(and(isNotNull(users.sandboxUntil), gt(users.sandboxUntil, now)));
  return row?.n ?? 0;
}

/**
 * Remove one sandbox: the workspaces it made, with their files queued for
 * purging, then the account. Only an account that is a sandbox is touched,
 * whatever id is passed: the check is in the statements themselves.
 */
export async function removeSandbox(db: Database, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [account] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, userId), isNotNull(users.sandboxUntil)))
      .for('update');
    if (!account) return;
    const made = await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.createdBy, userId));
    for (const workspace of made) await removeWorkspace(tx, workspace.id);
    await tx.delete(users).where(and(eq(users.id, userId), isNotNull(users.sandboxUntil)));
  });
}

/**
 * Remove every sandbox whose time is up, up to a batch. One that cannot be
 * removed is reported, signed out and moved to the back, so it never holds
 * up the rest and is never given more time; the count removed is returned.
 */
export async function removeExpiredSandboxes(
  db: Database,
  now: Date,
  onError: (userId: string, error: unknown) => void,
): Promise<number> {
  const due = await db
    .select({ id: users.id })
    .from(users)
    .where(and(isNotNull(users.sandboxUntil), lte(users.sandboxUntil, now)))
    // Least lately touched first: one that failed goes to the back.
    .orderBy(asc(users.updatedAt))
    .limit(BATCH);
  let removed = 0;
  for (const { id } of due) {
    try {
      await removeSandbox(db, id);
      removed += 1;
    } catch (error) {
      onError(id, error);
      // Its time stays as it was, so it stays signed out; its sessions go,
      // and it moves behind the rest until the next pass tries again.
      await db.delete(sessions).where(eq(sessions.userId, id));
      await db
        .update(users)
        .set({ updatedAt: sql`now()` })
        .where(and(eq(users.id, id), isNotNull(users.sandboxUntil)));
    }
  }
  return removed;
}

/**
 * Hold the count of sandboxes still, for the rest of this transaction: a
 * new one is counted and made under it, so a burst of visitors cannot all
 * pass the check before any is made.
 */
export async function lockSandboxCount(tx: Tx): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('sandbox-count'))`);
}
