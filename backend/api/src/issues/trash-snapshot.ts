import {
  type AuditActor,
  attachments,
  commentMentions,
  commentReactions,
  comments,
  customerRequests,
  type Executor,
  emailInMessages,
  issueBlocks,
  issueFieldValues,
  issueImports,
  issueLabels,
  issuePullRequests,
  issueRelations,
  issueStars,
  issues,
  issueWatchers,
  riskIssues,
  spaceThreadIssues,
  type Tx,
  timeEntries,
  trashedIssues,
} from '@robis/database';
import {
  type IssueSnapshot,
  SNAPSHOT_LISTS,
  type SnapshotList,
  type SnapshotRow,
  snapshotFileBytes,
  TRASH_KEEP_DAYS,
} from '@robis/shared';
import { getTableColumns, type SQL, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';

/**
 * Taking an issue's rows into the Trash, and writing them back: each row
 * as Postgres has it (`to_jsonb`), and back through
 * `jsonb_populate_recordset`, so every column comes and goes with its own
 * type and a column added later needs nothing here.
 */

const DAY_MS = 86_400_000;

/** Where each of a snapshot's lists comes from, and goes back to. */
export const LIST_TABLES: Readonly<Record<SnapshotList, PgTable>> = {
  comments,
  commentMentions,
  commentReactions,
  attachments,
  labels: issueLabels,
  watchers: issueWatchers,
  stars: issueStars,
  blocks: issueBlocks,
  relations: issueRelations,
  customerRequests,
  timeEntries,
  threadLinks: spaceThreadIssues,
  pullRequests: issuePullRequests,
  imports: issueImports,
  fieldValues: issueFieldValues,
  emailMessages: emailInMessages,
  riskLinks: riskIssues,
};

/** A jsonb value as the driver hands it: parsed already, or as text. */
const parsed = (value: unknown): unknown => (typeof value === 'string' ? JSON.parse(value) : value);

/** The rows `where` selects, each as Postgres writes it, without its search index. */
async function rowsOf(tx: Executor, table: PgTable, where: SQL): Promise<SnapshotRow[]> {
  const [row] = await tx.execute<{ rows: unknown }>(sql`
    select coalesce(jsonb_agg(to_jsonb(${table}.*) - 'search_vector'), '[]'::jsonb) as rows
      from ${table} where ${where}`);
  const rows = parsed(row?.rows);
  return Array.isArray(rows) ? (rows as SnapshotRow[]) : [];
}

/** The ids of this workspace's issues that `column` points at this one. */
async function pointingAt(tx: Executor, column: 'parent_id' | 'duplicate_of_id', at: Mine) {
  const rows = await tx.execute<{ id: string }>(sql`
    select id from issues
     where ${sql.identifier(column)} = ${at.issueId} and workspace_id = ${at.workspaceId}`);
  return [...rows].map((row) => row.id);
}

type Mine = { workspaceId: string; issueId: string };

/** Each list's rows for one issue: on it, or on its comments. */
function listWhere(list: SnapshotList, { workspaceId, issueId }: Mine): SQL {
  const table = LIST_TABLES[list];
  const ownComments = sql`(select id from comments where issue_id = ${issueId} and workspace_id = ${workspaceId})`;
  switch (list) {
    case 'commentMentions':
    case 'commentReactions':
      return sql`${table}.comment_id in ${ownComments}`;
    case 'blocks':
      return sql`(${table}.blocker_id = ${issueId} or ${table}.blocked_id = ${issueId}) and ${table}.workspace_id = ${workspaceId}`;
    case 'relations':
      return sql`(${table}.low_id = ${issueId} or ${table}.high_id = ${issueId}) and ${table}.workspace_id = ${workspaceId}`;
    default:
      return sql`${table}.issue_id = ${issueId} and ${table}.workspace_id = ${workspaceId}`;
  }
}

/** Everything the issue would take with it, read while its row is held. */
async function snapshotOf(tx: Executor, at: Mine): Promise<IssueSnapshot | null> {
  const [issue] = await rowsOf(
    tx,
    issues,
    sql`${issues}.id = ${at.issueId} and ${issues}.workspace_id = ${at.workspaceId}`,
  );
  if (!issue) return null;
  const lists = {} as Record<SnapshotList, SnapshotRow[]>;
  for (const list of SNAPSHOT_LISTS) {
    lists[list] = await rowsOf(tx, LIST_TABLES[list], listWhere(list, at));
  }
  return {
    version: 1,
    issue,
    ...lists,
    subIssueIds: await pointingAt(tx, 'parent_id', at),
    duplicateIds: await pointingAt(tx, 'duplicate_of_id', at),
  };
}

/**
 * Put an issue in the Trash, in the caller's transaction, before it is
 * deleted: its row is held first, so nothing is added to it between the
 * snapshot and the delete. False when it is not there (a concurrent delete
 * got there first).
 */
export async function moveToTrash(
  tx: Tx,
  actor: AuditActor,
  { workspaceId, issueId, key, title }: Mine & { key: string; title: string },
): Promise<boolean> {
  const held = await tx.execute<{ id: string }>(sql`
    select id from issues where id = ${issueId} and workspace_id = ${workspaceId} for update`);
  if ([...held].length === 0) return false;
  const snapshot = await snapshotOf(tx, { workspaceId, issueId });
  if (!snapshot) return false;
  const now = new Date();
  await tx.insert(trashedIssues).values({
    issueId,
    workspaceId,
    projectId: typeof snapshot.issue.project_id === 'string' ? snapshot.issue.project_id : null,
    key,
    title,
    deletedBy: actor.id,
    deletedAt: now,
    purgeAfter: new Date(now.getTime() + TRASH_KEEP_DAYS * DAY_MS),
    fileBytes: snapshotFileBytes(snapshot),
    snapshot,
  });
  return true;
}

/**
 * Write rows back into `table` as they were, every column they have but
 * one Postgres works out itself. A row already there again is left as it
 * is, unless `strict`, when the clash fails the restore.
 */
export async function insertRows(
  tx: Executor,
  table: PgTable,
  rows: readonly SnapshotRow[],
  strict = false,
): Promise<void> {
  const first = rows[0];
  if (!first) return;
  const columns = Object.values(getTableColumns(table))
    .filter((column) => !column.generated && !column.generatedIdentity && column.name in first)
    .map((column) => sql.identifier(column.name));
  const list = sql.join(columns, sql`, `);
  await tx.execute(sql`
    insert into ${table} (${list})
    select ${list} from jsonb_populate_recordset(null::${table}, ${JSON.stringify(rows)}::jsonb)
    ${strict ? sql`` : sql`on conflict do nothing`}`);
}
