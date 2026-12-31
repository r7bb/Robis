import {
  type BoardIssueJob,
  boardWatchers,
  type Database,
  issues,
  memberNow,
  NOTIFY_BOARD_ISSUE_JOB,
  notifications,
  notify,
  projects,
  users,
  workspaceMembers,
} from '@robis/database';
import { can, type Role } from '@robis/shared';
import { and, count, eq, gt, inArray } from 'drizzle-orm';
import type { JobHandler } from './runner.ts';

/**
 * The most board notices one person gets in an hour, across every board
 * they watch: past this, a burst (a script or an agent filing many at
 * once) stops reaching them, and the board itself shows the rest.
 */
export const BOARD_NOTICES_PER_HOUR = 20;
const HOUR_MS = 60 * 60 * 1000;

async function arrivalOf(db: Database, issueId: string) {
  const [row] = await db
    .select({
      id: issues.id,
      workspaceId: issues.workspaceId,
      projectId: issues.projectId,
      title: issues.title,
      number: issues.number,
      triageEnteredAt: issues.triageEnteredAt,
      assigneeId: issues.assigneeId,
      key: projects.key,
      boardName: projects.name,
      archived: projects.archived,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(eq(issues.id, issueId))
    .limit(1);
  return row ?? null;
}

/**
 * Who watches the board and may still read its issues: people, members of
 * the workspace now, in a role that reads issues, as things stand when the
 * notice goes out rather than when they chose to watch.
 */
async function watchersOf(db: Database, workspaceId: string, projectId: string) {
  const rows = await db
    .select({ userId: boardWatchers.userId, role: workspaceMembers.role })
    .from(boardWatchers)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, boardWatchers.workspaceId),
        eq(workspaceMembers.userId, boardWatchers.userId),
        memberNow(),
      ),
    )
    .innerJoin(users, eq(users.id, boardWatchers.userId))
    .where(
      and(
        eq(boardWatchers.workspaceId, workspaceId),
        eq(boardWatchers.projectId, projectId),
        eq(users.kind, 'human'),
      ),
    );
  return rows.filter((row) => can(row.role as Role, 'issue:read')).map((row) => row.userId);
}

/** Of these people, those already told of a full hour's worth of board notices. */
async function toldEnough(db: Database, userIds: readonly string[], now: Date) {
  if (userIds.length === 0) return new Set<string>();
  const rows = await db
    .select({ userId: notifications.userId, told: count() })
    .from(notifications)
    .where(
      and(
        inArray(notifications.userId, [...userIds]),
        eq(notifications.kind, 'board_issue'),
        gt(notifications.createdAt, new Date(now.getTime() - HOUR_MS)),
      ),
    )
    .groupBy(notifications.userId);
  return new Set(rows.filter((row) => row.told >= BOARD_NOTICES_PER_HOUR).map((row) => row.userId));
}

/**
 * Tell whoever watches a board that an issue arrived on it, filed straight
 * onto it or accepted from its triage. Said as things stand when this runs:
 * the issue gone, back in triage, or its board archived, nothing. Nobody
 * hears of an issue they brought themselves, its assignee hears of it as
 * theirs instead, someone no longer a member or no longer able to read
 * issues hears nothing, nobody hears more than an hour's share, and each
 * issue is told once.
 */
export const notifyBoardIssue: JobHandler = async (payload, { db }: { db: Database }) => {
  const job = (payload ?? {}) as Partial<BoardIssueJob>;
  if (!job.issueId || !job.actorId) {
    throw new Error(`${NOTIFY_BOARD_ISSUE_JOB}: issueId and actorId are required`);
  }
  const issue = await arrivalOf(db, job.issueId);
  if (!issue || issue.triageEnteredAt || issue.archived) return;
  // Whoever brought it knows; whoever it was given to hears of that already.
  const candidates = (await watchersOf(db, issue.workspaceId, issue.projectId)).filter(
    (userId) => userId !== job.actorId && userId !== issue.assigneeId,
  );
  const full = await toldEnough(db, candidates, new Date());
  const userIds = candidates.filter((userId) => !full.has(userId));
  if (userIds.length === 0) return;
  await notify(
    db,
    userIds.map((userId) => ({
      workspaceId: issue.workspaceId,
      userId,
      actorId: job.actorId!,
      kind: 'board_issue' as const,
      entityType: 'issue' as const,
      entityId: issue.id,
      dedupeKey: `board_issue:${issue.id}`,
      payload: {
        issueId: issue.id,
        issueKey: `${issue.key}-${issue.number}`,
        issueTitle: issue.title,
        // The board's name, in the field every line's mail reads.
        title: issue.boardName,
        // So the inbox can offer to stop watching the board it came from.
        projectId: issue.projectId,
      },
    })),
  );
};
