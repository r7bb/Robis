import { sql } from 'drizzle-orm';
import type { Executor } from './index.ts';

/**
 * Hold a named lock until this transaction ends, so two writers that check
 * a limit or an order and then write cannot both pass the check first.
 * Every place that names the same key waits on the same lock, so a key is
 * shared on purpose (`issue-tree:<board>` by sub-issues, plans and lists).
 *
 * The name is hashed by Postgres (`hashtext`), so two names may share a lock
 * by chance; that only makes a writer wait, never lets two through at once.
 */
export async function holdLock(tx: Pick<Executor, 'execute'>, key: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);
}
