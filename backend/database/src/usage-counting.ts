import { type UsageFeature, usageFeatureOfAudit } from '@robis/shared';
import { sql } from 'drizzle-orm';
import type { Executor, Tx } from './index.ts';

/**
 * The count itself (X5), apart from the rest of `usage-counts.ts` so the
 * audit trail can call it without importing what calls the audit trail.
 * The caller holds the workspace's audit chain lock: see that file.
 */

export function usageDayOf(at: Date): string {
  return at.toISOString().slice(0, 10);
}

/** One more use, on `at`'s day (UTC), if the workspace has opted in; nothing at all if not. */
export async function addUsage(
  db: Executor,
  workspaceId: string,
  feature: UsageFeature,
  at: Date,
): Promise<void> {
  await db.execute(sql`
    insert into usage_counts (workspace_id, day, feature, count)
    select w.id, ${usageDayOf(at)}::date, ${feature}, 1
    from workspaces w
    where w.id = ${workspaceId} and w.usage_counts_opt_in
    on conflict (workspace_id, day, feature) do update set count = usage_counts.count + 1`);
}

/**
 * Counts an audited change toward its feature, if it counts toward one.
 * Called by `recordAudit` in its own transaction, after the event, so it
 * already holds the workspace's audit chain lock.
 */
export async function countAuditedUsage(
  tx: Tx,
  workspaceId: string,
  eventType: string,
  at: Date,
): Promise<void> {
  const feature = usageFeatureOfAudit(eventType);
  if (feature) await addUsage(tx, workspaceId, feature, at);
}
