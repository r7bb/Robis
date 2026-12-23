import {
  type Database,
  type IssueUnblockedJob,
  issueBlocks,
  issues,
  NOTIFY_ISSUE_UNBLOCKED_JOB,
  notify,
  projects,
} from '@robis/database';
import { CLOSED_STATUSES } from '@robis/shared';
import { and, eq, inArray, isNotNull, isNull, notInArray } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { peopleToTell } from './notify-spaces.ts';
import type { JobHandler } from './runner.ts';

/** Out of the way of what it blocks: the same rule the board's Blocked mark uses. */
const OUT_OF_THE_WAY = CLOSED_STATUSES;

async function issueOf(db: Database, issueId: string) {
  const [row] = await db
    .select({
      id: issues.id,
      workspaceId: issues.workspaceId,
      status: issues.status,
      title: issues.title,
      number: issues.number,
      key: projects.key,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(eq(issues.id, issueId))
    .limit(1);
  return row ?? null;
}

/**
 * The issues this one blocked that now wait on nothing: still open, out of
 * triage, given to someone, in the same workspace, and with no other
 * blocker still open.
 */
async function freedBy(db: Database, blocker: { id: string; workspaceId: string }) {
  const waiting = await db
    .select({
      id: issues.id,
      title: issues.title,
      number: issues.number,
      key: projects.key,
      assigneeId: issues.assigneeId,
    })
    .from(issueBlocks)
    .innerJoin(issues, eq(issues.id, issueBlocks.blockedId))
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(issueBlocks.blockerId, blocker.id),
        eq(issues.workspaceId, blocker.workspaceId),
        notInArray(issues.status, [...OUT_OF_THE_WAY]),
        isNotNull(issues.assigneeId),
        // Still in triage, it is not on the board to start yet.
        isNull(issues.triageEnteredAt),
      ),
    );
  if (waiting.length === 0) return [];
  const other = alias(issues, 'other_blocker');
  const stillBlocked = await db
    .selectDistinct({ id: issueBlocks.blockedId })
    .from(issueBlocks)
    .innerJoin(other, eq(other.id, issueBlocks.blockerId))
    .where(
      and(
        inArray(
          issueBlocks.blockedId,
          waiting.map((issue) => issue.id),
        ),
        notInArray(other.status, [...OUT_OF_THE_WAY]),
      ),
    );
  const blocked = new Set(stillBlocked.map((row) => row.id));
  return waiting.filter((issue) => !blocked.has(issue.id));
}

/**
 * Tell whoever has an issue that what blocked it is out of the way, so it
 * can start. Said as things stand when this runs: the blocker moved back
 * out of Done or Cancelled by then, nothing; another blocker still open,
 * nothing yet. Each blocker frees an issue once, however often it moves.
 */
export const notifyIssueUnblocked: JobHandler = async (payload, { db }: { db: Database }) => {
  const job = (payload ?? {}) as Partial<IssueUnblockedJob>;
  if (!job.issueId) throw new Error(`${NOTIFY_ISSUE_UNBLOCKED_JOB}: issueId is required`);
  const blocker = await issueOf(db, job.issueId);
  if (!blocker || !OUT_OF_THE_WAY.includes(blocker.status as (typeof OUT_OF_THE_WAY)[number])) {
    return;
  }
  const actorId = job.actorId ?? null;
  for (const issue of await freedBy(db, blocker)) {
    const [userId] = await peopleToTell(
      db,
      blocker.workspaceId,
      [issue.assigneeId!],
      actorId ?? '',
    );
    if (!userId) continue;
    await notify(db, [
      {
        workspaceId: blocker.workspaceId,
        userId,
        actorId,
        kind: 'issue_unblocked',
        entityType: 'issue',
        entityId: issue.id,
        dedupeKey: `issue_unblocked:${issue.id}:${blocker.id}`,
        payload: {
          issueId: issue.id,
          issueKey: `${issue.key}-${issue.number}`,
          issueTitle: issue.title,
          blockerKey: `${blocker.key}-${blocker.number}`,
          blockerTitle: blocker.title,
        },
      },
    ]);
  }
};
