import {
  type AuditActor,
  type Database,
  holdLock,
  memberNow,
  projects,
  recordAudit,
  users,
  workspaceMembers,
} from '@robis/database';
import { and, eq, ne } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { applyImport, type ImportResult } from './apply.ts';
import { linkImported } from './links.ts';
import type { ImportedIssue } from './model.ts';
import { REMOTE_IMPORT_MAX_ISSUES, unmatchedPeople } from './remote.ts';

/**
 * Put a tracker's issues on a board (Linear, Jira): up to five thousand,
 * landed a batch at a time, each batch whole or not at all. An import
 * stopped partway (a timeout, a restart) keeps the batches it finished,
 * and running it again skips them, so it picks up where it stopped. Then
 * the links between them, and one entry in the trail for the lot, which
 * names the source and the counts, never the key or token used.
 *
 * Assignees are matched by email to people in the workspace and nobody is
 * ever invited; an address no member has leaves the issue unassigned, and
 * is counted (never kept) so the person importing knows.
 */

/** Issues a transaction: short enough not to hold the board for long. */
const BATCH = 250;

export type RemoteImportResult = ImportResult & { peopleNotMatched: number; linked: number };

/** The workspace's people (not agents) by lower-case email. */
async function membersByEmail(db: Database, workspaceId: string) {
  const rows = await db
    .select({ id: users.id, email: users.email })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(eq(workspaceMembers.workspaceId, workspaceId), memberNow(), ne(users.kind, 'agent')),
    );
  return new Map(rows.map((row) => [row.email.trim().toLowerCase(), row.id]));
}

async function estimatesInPoints(db: Database, workspaceId: string, projectId: string) {
  const [project] = await db
    .select({ scale: projects.estimateScale })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId)));
  if (!project) throw ApiError.notFound('Project not found');
  return project.scale !== 'time';
}

export async function applyRemoteImport(
  db: Database,
  actor: AuditActor,
  owner: { id: string; kind: string },
  input: { workspaceId: string; projectId: string; source: string; issues: ImportedIssue[] },
): Promise<RemoteImportResult> {
  const { workspaceId, projectId, source, issues } = input;
  if (issues.length > REMOTE_IMPORT_MAX_ISSUES) {
    throw ApiError.badRequest(
      `An import takes at most ${REMOTE_IMPORT_MAX_ISSUES} issues.`,
      'import_too_large',
    );
  }
  const members = await membersByEmail(db, workspaceId);
  const points = await estimatesInPoints(db, workspaceId, projectId);
  const totals: ImportResult = {
    found: issues.length,
    created: 0,
    skipped: 0,
    labelsCreated: 0,
    comments: 0,
  };
  const batches: ImportedIssue[][] = [];
  for (let at = 0; at < issues.length; at += BATCH) batches.push(issues.slice(at, at + BATCH));
  // Last batch first: each lands above the one before, so the board reads in the source's order.
  for (const batch of batches.reverse()) {
    const landed = await applyImport(
      db,
      actor,
      owner,
      { workspaceId, projectId, source, issues: batch },
      { audit: false, max: BATCH, members, points, makeStates: false },
    );
    totals.created += landed.created;
    totals.skipped += landed.skipped;
    totals.labelsCreated += landed.labelsCreated;
    totals.comments += landed.comments;
  }
  return db.transaction(async (tx) => {
    await holdLock(tx, `import:${projectId}`);
    const result: RemoteImportResult = {
      ...totals,
      peopleNotMatched: unmatchedPeople(issues, members),
      linked: await linkImported(tx, { workspaceId, projectId, userId: owner.id }, issues),
    };
    await recordAudit(tx, actor, {
      workspaceId,
      entityType: 'project',
      entityId: projectId,
      eventType: 'issues.imported',
      payload: { source, ...result },
    });
    return result;
  });
}
