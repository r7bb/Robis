import {
  type Database,
  issues,
  NOTIFY_TRIAGE_OUTCOME_JOB,
  notify,
  projects,
  type TriageOutcomeJob,
  users,
  workspaceMembers,
} from '@robis/database';
import { and, eq } from 'drizzle-orm';
import type { JobHandler } from './runner.ts';

const OUTCOMES = new Set(['accepted', 'declined', 'duplicate']);

/** The decided issue, with what its creator needs to hear and whether they still may. */
async function decided(db: Database, issueId: string) {
  const [row] = await db
    .select({
      id: issues.id,
      workspaceId: issues.workspaceId,
      number: issues.number,
      title: issues.title,
      createdBy: issues.createdBy,
      reason: issues.triageDeclinedReason,
      duplicateOfId: issues.duplicateOfId,
      projectKey: projects.key,
      creatorKind: users.kind,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .innerJoin(users, eq(users.id, issues.createdBy))
    .where(eq(issues.id, issueId))
    .limit(1);
  return row ?? null;
}

/** The key of the issue it was marked a copy of, if that is still there. */
async function originalKey(db: Database, duplicateOfId: string | null) {
  if (!duplicateOfId) return null;
  const [row] = await db
    .select({ number: issues.number, projectKey: projects.key })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(eq(issues.id, duplicateOfId))
    .limit(1);
  return row ? `${row.projectKey}-${row.number}` : null;
}

async function stillMember(db: Database, workspaceId: string, userId: string) {
  const [row] = await db
    .select({ userId: workspaceMembers.userId })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)))
    .limit(1);
  return Boolean(row);
}

/**
 * Tell whoever filed an issue what triage decided: once per issue, never the
 * person who decided, never an agent (its token's owner reads the board), and
 * not someone who has since left the workspace.
 */
export const notifyTriageOutcome: JobHandler = async (payload, { db }: { db: Database }) => {
  const job = (payload ?? {}) as Partial<TriageOutcomeJob>;
  if (!job.issueId || !job.actorId || !OUTCOMES.has(job.outcome ?? '')) {
    throw new Error(`${NOTIFY_TRIAGE_OUTCOME_JOB}: issueId, outcome and actorId are required`);
  }
  const issue = await decided(db, job.issueId);
  if (issue?.creatorKind !== 'human' || issue.createdBy === job.actorId) return;
  if (!(await stillMember(db, issue.workspaceId, issue.createdBy))) return;
  const duplicateOf =
    job.outcome === 'duplicate' ? await originalKey(db, issue.duplicateOfId) : null;
  await notify(db, [
    {
      userId: issue.createdBy,
      workspaceId: issue.workspaceId,
      actorId: job.actorId,
      kind: 'triage_outcome',
      entityType: 'issue',
      entityId: issue.id,
      // One decision per issue: it leaves triage once.
      dedupeKey: `triage_outcome:${issue.id}`,
      // In the fields every notice's mail line reads: the outcome as `change`,
      // a decline's reason as `body`, a copy's original as `excerpt`.
      payload: {
        issueId: issue.id,
        issueKey: `${issue.projectKey}-${issue.number}`,
        issueTitle: issue.title,
        change: job.outcome,
        ...(job.outcome === 'declined' && issue.reason ? { body: issue.reason } : {}),
        ...(duplicateOf ? { excerpt: duplicateOf, duplicateOfId: issue.duplicateOfId } : {}),
      },
    },
  ]);
};
