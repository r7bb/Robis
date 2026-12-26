import { type AuditActor, cycles, issues, projects, type Tx } from '@robis/database';
import { and, asc, eq, notInArray } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { FINISHED } from '../routes/cycle-counts.ts';
import { applyIssueUpdate } from '../routes/issue-writes.ts';

/**
 * Move a cycle's unfinished issues to another of the board's cycles, each
 * recorded as an edit to its cycle. The target is held so it cannot be
 * removed part way, and the issues are locked in id order so two moves at
 * once cannot deadlock. Returns the ids moved.
 */
export async function moveUnfinished(
  tx: Tx,
  actor: AuditActor,
  job: {
    workspaceId: string;
    projectId: string;
    fromId: string;
    fromEndsOn: string;
    toId: string;
    delegateId: string | null;
  },
): Promise<string[]> {
  const [target] = await tx
    .select({ id: cycles.id, endsOn: cycles.endsOn })
    .from(cycles)
    .where(
      and(
        eq(cycles.id, job.toId),
        eq(cycles.workspaceId, job.workspaceId),
        eq(cycles.projectId, job.projectId),
      ),
    )
    .for('share');
  if (!target) throw ApiError.badRequest('That cycle is not on this board', 'bad_cycle');
  // Work left over goes on, never back into a cycle that is over sooner.
  if (target.endsOn < job.fromEndsOn) {
    throw ApiError.badRequest('Move them to a cycle that ends later', 'earlier_cycle');
  }

  const rows = await tx
    .select({ issue: issues, projectKey: projects.key })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issues.workspaceId, job.workspaceId),
        eq(issues.cycleId, job.fromId),
        notInArray(issues.status, [...FINISHED]),
      ),
    )
    .orderBy(asc(issues.id))
    .for('update', { of: issues });
  for (const { issue, projectKey } of rows) {
    await applyIssueUpdate(tx, actor, {
      workspaceId: job.workspaceId,
      issueId: issue.id,
      input: { cycleId: job.toId },
      delegateId: job.delegateId,
      issueKey: `${projectKey}-${issue.number}`,
      title: issue.title,
      previous: issue,
    });
  }
  return rows.map((row) => row.issue.id);
}
