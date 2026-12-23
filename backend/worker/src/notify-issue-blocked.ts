import {
  type Database,
  type IssueBlockedJob,
  issueBlocks,
  issues,
  NOTIFY_ISSUE_BLOCKED_JOB,
  notify,
  projects,
} from '@robis/database';
import { CLOSED_STATUSES } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { peopleToTell } from './notify-spaces.ts';
import type { JobHandler } from './runner.ts';

/** Finished work neither waits nor holds anything up: the board's own rule. */
const FINISHED = new Set<string>(CLOSED_STATUSES);

async function issueOf(db: Database, issueId: string) {
  const [row] = await db
    .select({
      id: issues.id,
      workspaceId: issues.workspaceId,
      status: issues.status,
      title: issues.title,
      number: issues.number,
      key: projects.key,
      assigneeId: issues.assigneeId,
      triageEnteredAt: issues.triageEnteredAt,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(eq(issues.id, issueId))
    .limit(1);
  return row ?? null;
}

async function stillLinked(db: Database, blockedId: string, blockerId: string) {
  const [row] = await db
    .select({ blockerId: issueBlocks.blockerId })
    .from(issueBlocks)
    .where(and(eq(issueBlocks.blockedId, blockedId), eq(issueBlocks.blockerId, blockerId)))
    .limit(1);
  return Boolean(row);
}

/**
 * Tell whoever has an issue that someone made it wait on another, so a
 * plan that just changed does not go unnoticed. Said as things stand when
 * this runs: the link taken off by then, either issue finished, the issue
 * still in triage or given to nobody, nothing. Nobody hears of a link they
 * made themselves, and each link is told once.
 */
export const notifyIssueBlocked: JobHandler = async (payload, { db }: { db: Database }) => {
  const job = (payload ?? {}) as Partial<IssueBlockedJob>;
  if (!job.issueId || !job.blockerId || !job.actorId) {
    throw new Error(`${NOTIFY_ISSUE_BLOCKED_JOB}: issueId, blockerId and actorId are required`);
  }
  const [issue, blocker] = await Promise.all([
    issueOf(db, job.issueId),
    issueOf(db, job.blockerId),
  ]);
  if (!issue || !blocker || issue.workspaceId !== blocker.workspaceId) return;
  if (FINISHED.has(issue.status) || FINISHED.has(blocker.status)) return;
  if (!issue.assigneeId || issue.triageEnteredAt) return;
  if (!(await stillLinked(db, issue.id, blocker.id))) return;
  const [userId] = await peopleToTell(db, issue.workspaceId, [issue.assigneeId], job.actorId);
  if (!userId) return;
  await notify(db, [
    {
      workspaceId: issue.workspaceId,
      userId,
      actorId: job.actorId,
      kind: 'issue_blocked',
      entityType: 'issue',
      entityId: issue.id,
      dedupeKey: `issue_blocked:${issue.id}:${blocker.id}`,
      payload: {
        issueId: issue.id,
        issueKey: `${issue.key}-${issue.number}`,
        issueTitle: issue.title,
        blockerKey: `${blocker.key}-${blocker.number}`,
        blockerTitle: blocker.title,
      },
    },
  ]);
};
