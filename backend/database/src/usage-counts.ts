import {
  type ShownUsage,
  shownUsage,
  USAGE_FEATURES,
  USAGE_MIN_SHOWN,
  USAGE_RETENTION_MONTHS,
  type UsageFeature,
  usagePeriod,
} from '@robis/shared';
import { eq, lt, sql } from 'drizzle-orm';
import { type AuditActor, lockAuditChain, recordAudit } from './audit.ts';
import type { Database, Executor, Tx } from './index.ts';
import { usageCounts, workspaces } from './schema.ts';
import { addUsage, usageDayOf } from './usage-counting.ts';

/**
 * Honest usage counts (X5): see `usage-counts.ts` in the contracts.
 *
 * Counting is one statement that adds one to the workspace's row for the
 * day and feature, and only while the workspace has opted in: for one
 * that has not, it inserts nothing, logs nothing and leaves nothing.
 *
 * Turning the switch off must leave no row behind, even with a count
 * under way at that moment. Every count is made holding the workspace's
 * audit chain lock (an audited change holds it already; a route's count
 * takes it), and the switch deletes the rows after its own audit event,
 * so holding that lock too: a count either finished before, and its row
 * is deleted, or waits and then finds the switch off.
 */

/**
 * Counts a use that leaves no audit event (a chat message, opening
 * Rewind). A workspace that has not opted in is read and left: no lock,
 * no row. One that has takes the chain lock for the moment of the count.
 */
export async function countUsage(
  db: Database,
  workspaceId: string,
  feature: UsageFeature,
  at: Date = new Date(),
): Promise<void> {
  const [row] = await db
    .select({ optedIn: workspaces.usageCountsOptIn })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  if (!row?.optedIn) return;
  await db.transaction(async (tx) => {
    await lockAuditChain(tx, workspaceId);
    await addUsage(tx, workspaceId, feature, at);
  });
}

/**
 * The owner's switch. On starts counting from the next use; off stops at
 * once and deletes every count kept for the workspace. Both are audited.
 * Says whether the workspace was found.
 */
export async function setUsageCountsOptIn(
  tx: Tx,
  actor: AuditActor,
  workspaceId: string,
  enabled: boolean,
): Promise<boolean> {
  const [row] = await tx
    .update(workspaces)
    .set({ usageCountsOptIn: enabled, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId))
    .returning({ id: workspaces.id });
  if (!row) return false;
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: enabled ? 'workspace.usage_counts_on' : 'workspace.usage_counts_off',
    payload: {},
  });
  // After the event: its chain lock is held now (see the top of the file).
  if (!enabled) await tx.delete(usageCounts).where(eq(usageCounts.workspaceId, workspaceId));
  return true;
}

/** Whether the workspace has opted in; one not found has not. */
export async function usageCountsOptedIn(db: Executor, workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ optedIn: workspaces.usageCountsOptIn })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  return row?.optedIn ?? false;
}

export type FeatureUsage = ShownUsage & { feature: UsageFeature };

/**
 * One workspace's counts over the last `USAGE_REPORT_DAYS` days, for its
 * owner: every feature in the list, each total held back in the query
 * itself when below ten, so a small number never leaves the database.
 */
export async function workspaceUsage(
  db: Executor,
  workspaceId: string,
  now: Date = new Date(),
): Promise<{ from: string; to: string; features: FeatureUsage[] }> {
  const { from, to } = usagePeriod(now);
  const rows = (await db.execute(sql`
    select feature,
      case when sum(count) >= ${USAGE_MIN_SHOWN} then sum(count)::int end as total
    from usage_counts
    where workspace_id = ${workspaceId} and day between ${from}::date and ${to}::date
    group by feature`)) as unknown as { feature: string; total: number | null }[];
  const totals = new Map(rows.map((row) => [row.feature, row.total]));
  return {
    from,
    to,
    features: USAGE_FEATURES.map((feature) => ({
      feature,
      ...shownUsage(totals.get(feature) ?? null),
    })),
  };
}

export type UsageReportRow = { feature: UsageFeature; total: ShownUsage; workspaces: ShownUsage };

export type UsageReport = {
  from: string;
  to: string;
  /** How many workspaces share their counts now. */
  sharing: ShownUsage;
  features: UsageReportRow[];
};

/**
 * The report for the people who run the server: per feature, the total
 * across every opted in workspace over the last `USAGE_REPORT_DAYS` days
 * and how many of them used it. The one query here that reads more than
 * one workspace, and it only ever adds them together: no figure in it
 * names or belongs to one workspace, and below ten each is held back in
 * the query itself.
 */
export async function usageReport(db: Executor, now: Date = new Date()): Promise<UsageReport> {
  const { from, to } = usagePeriod(now);
  const rows = (await db.execute(sql`
    select u.feature,
      case when sum(u.count) >= ${USAGE_MIN_SHOWN} then sum(u.count)::int end as total,
      case when count(distinct u.workspace_id) >= ${USAGE_MIN_SHOWN}
        then count(distinct u.workspace_id)::int end as workspaces
    from usage_counts u
    join workspaces w on w.id = u.workspace_id and w.usage_counts_opt_in
    where u.day between ${from}::date and ${to}::date
    group by u.feature`)) as unknown as {
    feature: string;
    total: number | null;
    workspaces: number | null;
  }[];
  const [sharing] = (await db.execute(sql`
    select case when count(*) >= ${USAGE_MIN_SHOWN} then count(*)::int end as sharing
    from workspaces where usage_counts_opt_in`)) as unknown as { sharing: number | null }[];
  const byFeature = new Map(rows.map((row) => [row.feature, row]));
  return {
    from,
    to,
    sharing: shownUsage(sharing?.sharing ?? null),
    features: USAGE_FEATURES.map((feature) => {
      const row = byFeature.get(feature);
      return {
        feature,
        total: shownUsage(row?.total ?? null),
        workspaces: shownUsage(row?.workspaces ?? null),
      };
    }),
  };
}

/** The first day kept: `USAGE_RETENTION_MONTHS` months before `now`'s day (UTC). */
export function usageKeptFrom(now: Date): string {
  const kept = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - USAGE_RETENTION_MONTHS, now.getUTCDate()),
  );
  return usageDayOf(kept);
}

/** Deletes counts older than `USAGE_RETENTION_MONTHS` months, every workspace's. Returns how many. */
export async function pruneUsageCounts(db: Executor, now: Date = new Date()): Promise<number> {
  const removed = await db
    .delete(usageCounts)
    .where(lt(usageCounts.day, usageKeptFrom(now)))
    .returning({ day: usageCounts.day });
  return removed.length;
}
