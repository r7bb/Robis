import {
  type AuditActor,
  boardFields,
  boardStates,
  customers,
  cycles,
  type Database,
  type Executor,
  enqueue,
  holdLock,
  issueBlocks,
  issues,
  labels,
  memberNow,
  milestones,
  pgErrorCode,
  projects,
  queueKeysPurge,
  queueTrashedFilePurge,
  recordAudit,
  releases,
  requestForms,
  riskIssues,
  risks,
  scheduleRecurring,
  spaceThreads,
  TRASH_PURGE_JOB,
  type Tx,
  trashedBoard,
  trashedIssues,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  cycleNotOver,
  forgetPersonInSnapshot,
  planRestore,
  type RestoreFacts,
  RISK_ISSUES_MAX,
  SNAPSHOT_LISTS,
  type SnapshotRow,
  snapshotFileBytes,
  snapshotFileKeys,
  snapshotReferences,
} from '@robis/shared';
import { and, asc, eq, inArray, isNull, lte, type SQL, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { waitsOn } from '../routes/issue-blocks.ts';
import { fieldLike } from './field-values.ts';
import { insertRows, LIST_TABLES } from './trash-snapshot.ts';

/**
 * The Trash's own writes: bringing an issue back, and removing what is in
 * it for good, by hand or once its days are up. The snapshot is taken in
 * `trash-snapshot.ts` when the issue is deleted; what comes back with it is
 * decided in `issue-trash.ts`; here it is read and written.
 */

/** How often the API looks for what is past its days. */
const TRASH_PURGE_EVERY_MS = 60 * 60_000;
/** Issues removed for good in one transaction. */
const PURGE_BATCH = 100;
/** How far up a tree is walked: as far as a tree may go (issue-tree.ts). */
const TREE_DEPTH_MAX = 50;

type Trashed = typeof trashedIssues.$inferSelect;
type Mine = { workspaceId: string; issueId: string };

/** The one item, held for the rest of the transaction; not found otherwise. */
async function heldItem(tx: Tx, { workspaceId, issueId }: Mine): Promise<Trashed> {
  const [item] = await tx
    .select()
    .from(trashedIssues)
    .where(and(eq(trashedIssues.issueId, issueId), eq(trashedIssues.workspaceId, workspaceId)))
    .for('update');
  if (!item) throw ApiError.notFound('That issue is not in the Trash');
  return item;
}

/** Its board, held so it cannot be archived or deleted while the issue comes back. */
async function heldBoard(tx: Tx, item: Trashed) {
  if (!item.projectId) {
    throw ApiError.conflict('Its board has been deleted, so it cannot come back', 'board_gone');
  }
  const [board] = await tx
    .select({ id: projects.id, archived: projects.archived })
    .from(projects)
    .where(and(eq(projects.id, item.projectId), eq(projects.workspaceId, item.workspaceId)))
    .for('share');
  if (!board) {
    throw ApiError.conflict('Its board has been deleted, so it cannot come back', 'board_gone');
  }
  if (board.archived) {
    throw ApiError.conflict('Its board is archived: bring the board back first', 'board_archived');
  }
  return board.id;
}

/** Refuse plainly if its id or its number on the board has been taken since. */
async function assertFree(tx: Tx, item: Trashed, projectId: string) {
  const number = item.snapshot.issue.number;
  const [taken] = await tx
    .select({ id: issues.id })
    .from(issues)
    .where(
      sql`${issues}.id = ${item.issueId} or (${issues}.project_id = ${projectId} and ${issues}.number = ${typeof number === 'number' ? number : -1})`,
    )
    .limit(1);
  if (taken) {
    throw ApiError.conflict('Another issue has its id or number now', 'issue_taken');
  }
}

const idSet = (rows: readonly { id: string }[]) => new Set(rows.map((row) => row.id));

/** Ids of `table` in this workspace among `ids`, each held until the change ends. */
async function existing(
  tx: Executor,
  table: typeof labels | typeof customers | typeof spaceThreads | typeof issues,
  workspaceId: string,
  ids: readonly string[],
) {
  if (ids.length === 0) return new Set<string>();
  return idSet(
    await tx
      .select({ id: table.id })
      .from(table)
      .where(and(eq(table.workspaceId, workspaceId), inArray(table.id, [...ids])))
      // Held until the restore is written, so none goes in between.
      .orderBy(asc(table.id))
      .for('share'),
  );
}

/** Ids among `ids` of rows on this board: milestones, its own statuses, request forms. */
async function onBoard(
  tx: Executor,
  table: typeof milestones | typeof boardStates | typeof requestForms,
  at: { workspaceId: string; projectId: string },
  ids: readonly string[],
) {
  if (ids.length === 0) return new Set<string>();
  return idSet(
    await tx
      .select({ id: table.id })
      .from(table)
      .where(
        and(
          eq(table.workspaceId, at.workspaceId),
          eq(table.projectId, at.projectId),
          inArray(table.id, [...ids]),
        ),
      ),
  );
}

async function openCyclesOf(
  tx: Executor,
  at: { workspaceId: string; projectId: string },
  ids: readonly string[],
  now: Date,
) {
  if (ids.length === 0) return new Set<string>();
  const rows = await tx
    .select({
      id: cycles.id,
      startsOn: cycles.startsOn,
      endsOn: cycles.endsOn,
      timeZone: cycles.timeZone,
    })
    .from(cycles)
    .where(
      and(
        eq(cycles.workspaceId, at.workspaceId),
        eq(cycles.projectId, at.projectId),
        inArray(cycles.id, [...ids]),
      ),
    )
    .for('share');
  return idSet(rows.filter((cycle) => cycleNotOver(cycle, now)));
}

/** A release it may be in again: still to ship, or shipped before it was deleted. */
async function releasesFor(tx: Executor, item: Trashed, ids: readonly string[]) {
  if (ids.length === 0) return new Set<string>();
  const rows = await tx
    .select({ id: releases.id, shippedAt: releases.shippedAt })
    .from(releases)
    .where(and(eq(releases.workspaceId, item.workspaceId), inArray(releases.id, [...ids])))
    .for('share');
  return idSet(rows.filter((r) => r.shippedAt === null || r.shippedAt <= item.deletedAt));
}

/** The parent and every issue above it, walking up as far as a tree may go. */
async function treeAbove(tx: Executor, workspaceId: string, parentId: string) {
  const rows = await tx.execute<{ id: string }>(sql`
    with recursive up(id, parent_id, depth) as (
      select id, parent_id, 1 from issues where id = ${parentId} and workspace_id = ${workspaceId}
      union all
      select i.id, i.parent_id, up.depth + 1
        from issues i join up on i.id = up.parent_id
       where up.depth < ${TREE_DEPTH_MAX} and i.workspace_id = ${workspaceId}
    )
    select id from up`);
  return new Set([...rows].map((row) => row.id));
}

/** Sub-issues and copies it may take back: still here, on its board where that matters, unclaimed since. */
async function freeOf(
  tx: Executor,
  at: { workspaceId: string; projectId: string },
  ids: readonly string[],
  column: 'parent' | 'duplicate',
) {
  if (ids.length === 0) return new Set<string>();
  const claimed = column === 'parent' ? issues.parentId : issues.duplicateOfId;
  const rows = await tx
    .select({ id: issues.id })
    .from(issues)
    .where(
      and(
        eq(issues.workspaceId, at.workspaceId),
        inArray(issues.id, [...ids]),
        isNull(claimed),
        column === 'parent' ? eq(issues.projectId, at.projectId) : undefined,
      ),
    )
    .for('update');
  return idSet(rows);
}

/** Its board's fields still there among `ids`, each held until the restore is written. */
async function fieldsStill(
  tx: Executor,
  at: { workspaceId: string; projectId: string },
  ids: readonly string[],
) {
  if (ids.length === 0) return new Map();
  const rows = await tx
    .select()
    .from(boardFields)
    .where(
      and(
        eq(boardFields.workspaceId, at.workspaceId),
        eq(boardFields.projectId, at.projectId),
        inArray(boardFields.id, [...ids]),
      ),
    )
    .orderBy(asc(boardFields.id))
    .for('share');
  return new Map(rows.map((row) => [row.id, fieldLike(row)]));
}

/**
 * Risks among `ids` still in the workspace with room for one more issue,
 * each held until the restore is written, so a link made meanwhile waits.
 */
async function risksWithRoom(tx: Executor, workspaceId: string, ids: readonly string[]) {
  if (ids.length === 0) return new Set<string>();
  const held = await tx
    .select({ id: risks.id })
    .from(risks)
    .where(and(eq(risks.workspaceId, workspaceId), inArray(risks.id, [...ids])))
    .orderBy(asc(risks.id))
    .for('update');
  if (held.length === 0) return new Set<string>();
  const full = await tx
    .select({ id: riskIssues.riskId })
    .from(riskIssues)
    .where(
      inArray(
        riskIssues.riskId,
        held.map((risk) => risk.id),
      ),
    )
    .groupBy(riskIssues.riskId)
    .having(sql`count(*) >= ${RISK_ISSUES_MAX}`);
  const fullIds = idSet(full);
  return new Set([...idSet(held)].filter((id) => !fullIds.has(id)));
}

/** What still stands, in the issue's own workspace and board, for `planRestore`. */
async function factsFor(
  tx: Tx,
  item: Trashed,
  projectId: string,
  restorerId: string,
): Promise<RestoreFacts> {
  const refs = snapshotReferences(item.snapshot);
  const at = { workspaceId: item.workspaceId, projectId };
  const now = new Date();
  // Sub-issue links change under the board's tree lock, as anywhere else.
  await holdLock(tx, `issue-tree:${projectId}`);
  const parentId = item.snapshot.issue.parent_id;
  const parent =
    typeof parentId === 'string'
      ? await tx
          .select({ id: issues.id })
          .from(issues)
          .where(
            and(
              eq(issues.id, parentId),
              eq(issues.workspaceId, item.workspaceId),
              eq(issues.projectId, projectId),
            ),
          )
          .for('share')
      : [];
  const above = parent[0] ? await treeAbove(tx, item.workspaceId, parent[0].id) : new Set();
  const subIssues = await freeOf(tx, at, item.snapshot.subIssueIds, 'parent');
  const people = refs.users.length
    ? await tx
        .select({ id: users.id, deletedAt: users.deletedAt })
        .from(users)
        .where(inArray(users.id, refs.users))
    : [];
  const members = refs.users.length
    ? await tx
        .select({ id: workspaceMembers.userId })
        .from(workspaceMembers)
        .where(
          and(
            eq(workspaceMembers.workspaceId, item.workspaceId),
            inArray(workspaceMembers.userId, refs.users),
            memberNow(),
          ),
        )
    : [];
  return {
    restorerId,
    users: idSet(people),
    liveUsers: idSet(people.filter((person) => person.deletedAt === null)),
    members: idSet(members),
    labels: await existing(tx, labels, item.workspaceId, refs.labels),
    issues: await existing(tx, issues, item.workspaceId, refs.issues),
    parentAllowed: parent.length > 0,
    // Never one now above it: taking it back would make a loop.
    freeSubIssues: new Set([...subIssues].filter((id) => !above.has(id))),
    freeDuplicates: await freeOf(tx, at, item.snapshot.duplicateIds, 'duplicate'),
    openCycles: await openCyclesOf(tx, at, refs.cycles, now),
    milestones: await onBoard(tx, milestones, at, refs.milestones),
    states: await onBoard(tx, boardStates, at, refs.states),
    releases: await releasesFor(tx, item, refs.releases),
    customers: await existing(tx, customers, item.workspaceId, refs.customers),
    threads: await existing(tx, spaceThreads, item.workspaceId, refs.threads),
    requestForms: await onBoard(tx, requestForms, at, refs.requestForms),
    fields: await fieldsStill(tx, at, refs.fields),
    risks: await risksWithRoom(tx, item.workspaceId, refs.risks),
  };
}

/**
 * Its waiting-on links: those it waits on come back as they were; those
 * waiting on it only where that closes no loop, as a new link would be
 * refused (issue-blocks.ts).
 */
async function restoreBlocks(tx: Tx, workspaceId: string, issueId: string, rows: SnapshotRow[]) {
  if (rows.length === 0) return;
  await holdLock(tx, `blocks:${workspaceId}`);
  const waitsFor = rows.filter((row) => row.blocked_id === issueId);
  await insertRows(tx, issueBlocks, waitsFor);
  for (const row of rows.filter((r) => r.blocker_id === issueId)) {
    const blocked = typeof row.blocked_id === 'string' ? row.blocked_id : null;
    if (!blocked || (await waitsOn(tx, issueId, blocked))) continue;
    await insertRows(tx, issueBlocks, [row]);
  }
}

/** Mend the links other issues had to it: its sub-issues and its copies. */
async function relink(
  tx: Tx,
  workspaceId: string,
  issueId: string,
  plan: { reattachSubIssues: string[]; remarkDuplicates: string[] },
) {
  if (plan.reattachSubIssues.length) {
    await tx
      .update(issues)
      .set({ parentId: issueId })
      .where(
        and(
          eq(issues.workspaceId, workspaceId),
          inArray(issues.id, plan.reattachSubIssues),
          isNull(issues.parentId),
        ),
      );
  }
  if (plan.remarkDuplicates.length) {
    await tx
      .update(issues)
      .set({ duplicateOfId: issueId })
      .where(
        and(
          eq(issues.workspaceId, workspaceId),
          inArray(issues.id, plan.remarkDuplicates),
          isNull(issues.duplicateOfId),
        ),
      );
  }
}

const UNIQUE_VIOLATION = '23505';

/**
 * Bring an issue back from the Trash onto its board, as the same issue
 * with the same key, with what still makes sense of what it had, in the
 * caller's transaction. Recorded on the trail. Refused when its board has
 * gone or is archived, or its id or number has been taken since.
 */
export async function restoreFromTrash(
  tx: Tx,
  actor: AuditActor & { id: string },
  at: Mine,
): Promise<{ id: string; key: string; projectId: string; title: string }> {
  const item = await heldItem(tx, at);
  const projectId = await heldBoard(tx, item);
  await assertFree(tx, item, projectId);
  const plan = planRestore(item.snapshot, await factsFor(tx, item, projectId, actor.id));

  // Every row goes back into this workspace, whatever the copy says.
  const ours = (row: SnapshotRow): SnapshotRow =>
    'workspace_id' in row ? { ...row, workspace_id: item.workspaceId } : row;
  await insertRows(
    tx,
    issues,
    [ours({ ...plan.issue, project_id: projectId, workspace_id: item.workspaceId })],
    true,
  ).catch((error: unknown) => {
    // Taken in the moment since it was checked: refused plainly, as then.
    if (pgErrorCode(error) === UNIQUE_VIOLATION) {
      throw ApiError.conflict('Another issue has its id or number now', 'issue_taken');
    }
    throw error;
  });
  for (const list of SNAPSHOT_LISTS) {
    if (list === 'blocks') continue;
    await insertRows(tx, LIST_TABLES[list], plan.lists[list].map(ours));
  }
  await restoreBlocks(tx, item.workspaceId, item.issueId, plan.lists.blocks);
  await relink(tx, item.workspaceId, item.issueId, plan);
  // A file left out (its comment could not come back) has no row to reach it any more.
  const kept = new Set(plan.lists.attachments.map((file) => file.storage_key));
  await queueKeysPurge(
    tx,
    snapshotFileKeys(item.snapshot).filter((key) => !kept.has(key)),
  );

  await tx
    .delete(trashedIssues)
    .where(
      and(eq(trashedIssues.issueId, item.issueId), eq(trashedIssues.workspaceId, item.workspaceId)),
    );
  await recordAudit(tx, actor, {
    workspaceId: item.workspaceId,
    entityType: 'issue',
    entityId: item.issueId,
    eventType: 'issue.restored',
    payload: { key: item.key, title: item.title },
  });
  return { id: item.issueId, key: item.key, projectId, title: item.title };
}

/**
 * Remove for good the items `where` selects, files and all, in the
 * caller's transaction: each is held first, so one being brought back
 * meanwhile is either back already or waits and then finds nothing.
 */
export async function purgeTrashed(
  tx: Tx,
  where: SQL,
  limit?: number,
): Promise<
  { issueId: string; workspaceId: string; key: string; title: string; projectId: string | null }[]
> {
  const query = tx
    .select({ issueId: trashedIssues.issueId })
    .from(trashedIssues)
    .where(where)
    .orderBy(asc(trashedIssues.purgeAfter));
  // The hourly look takes a batch and steps round rows held elsewhere; by
  // hand, every row asked for is waited for.
  const held =
    limit === undefined
      ? await query.for('update')
      : await query.limit(limit).for('update', { skipLocked: true });
  if (held.length === 0) return [];
  const ids = inArray(
    trashedIssues.issueId,
    held.map((row) => row.issueId),
  );
  await queueTrashedFilePurge(tx, ids);
  return tx
    .delete(trashedIssues)
    .where(ids)
    .returning({
      issueId: trashedIssues.issueId,
      workspaceId: trashedIssues.workspaceId,
      key: trashedIssues.key,
      title: trashedIssues.title,
      // The board it was on, kept for the trail once the issue is gone for good.
      projectId: sql<string | null>`${trashedBoard()}`,
    });
}

/** Remove everything past its days, a batch at a time. Returns how many went. */
export async function runTrashPurge(db: Database, now: Date = new Date()): Promise<number> {
  let purged = 0;
  for (;;) {
    const batch = await db.transaction((tx) =>
      purgeTrashed(tx, lte(trashedIssues.purgeAfter, now), PURGE_BATCH),
    );
    purged += batch.length;
    if (batch.length < PURGE_BATCH) return purged;
  }
}

/**
 * The job's handler: a look, then the next one queued. A failed look is
 * logged, not thrown, so the chain of looks never splits in two.
 */
export function trashPurgeHandler(
  db: Database,
  log: { error: (fields: object, message: string) => void },
) {
  return async () => {
    try {
      await runTrashPurge(db);
    } catch (error) {
      log.error({ err: error }, 'trash: a look failed; trying again at the next');
    }
    await enqueue(db, TRASH_PURGE_JOB, {}, { delayMs: TRASH_PURGE_EVERY_MS });
  };
}

/** One chain of looks, however often the API restarts. */
export async function scheduleTrashPurge(db: Database) {
  await scheduleRecurring(db, [{ kind: TRASH_PURGE_JOB, delayMs: TRASH_PURGE_EVERY_MS }]);
}

/**
 * Take one person's own marks out of the Trash when their account goes,
 * as they are taken out of the live tables (`forgetPersonInSnapshot`). The
 * files of the voice notes it takes out are queued for removal in the same
 * transaction, since no snapshot points at them any more.
 */
export async function forgetInTrash(tx: Executor, userId: string) {
  const rows = await tx
    .select({ issueId: trashedIssues.issueId, snapshot: trashedIssues.snapshot })
    .from(trashedIssues)
    .where(sql`${trashedIssues.snapshot}::text like ${`%${userId}%`}`)
    .for('update');
  for (const row of rows) {
    const forgotten = forgetPersonInSnapshot(row.snapshot, userId);
    const kept = new Set(snapshotFileKeys(forgotten));
    await queueKeysPurge(
      tx,
      snapshotFileKeys(row.snapshot).filter((key) => !kept.has(key)),
    );
    await tx
      .update(trashedIssues)
      .set({ snapshot: forgotten, fileBytes: snapshotFileBytes(forgotten) })
      .where(eq(trashedIssues.issueId, row.issueId));
  }
}
