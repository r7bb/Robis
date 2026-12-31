import {
  type Database,
  issues,
  memberNow,
  notify,
  projects,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { CLOSED_STATUSES } from '@robis/shared';
import { log } from '@robis/telemetry/log';
import { and, eq, gte, lte, notInArray } from 'drizzle-orm';
import { isTomorrowMorning, nearDays } from './day-before.ts';

/** The job that looks for issues due tomorrow. */
export const ISSUE_DUE_JOB = 'issues.due';

type Due = {
  id: string;
  workspaceId: string;
  title: string;
  dueOn: string;
  assigneeId: string;
  key: string;
  number: number;
};

/** Tell the assignee of one issue that it is due tomorrow, once for that day. */
async function tellAbout(db: Database, issue: Due) {
  await notify(db, [
    {
      userId: issue.assigneeId,
      workspaceId: issue.workspaceId,
      actorId: null,
      kind: 'issue_due',
      entityType: 'issue',
      entityId: issue.id,
      // The day is in the key: an issue moved to a later day is told again.
      dedupeKey: `issue_due:${issue.id}:${issue.dueOn}`,
      payload: {
        issueId: issue.id,
        issueKey: `${issue.key}-${issue.number}`,
        issueTitle: issue.title,
        // So the inbox can say today or tomorrow as it is read, not as it was sent.
        dueOn: issue.dueOn,
      },
    },
  ]);
}

/**
 * The day before an issue is due, from nine in the morning on its
 * assignee's own clock (the local time they share, else their quiet hours'
 * zone, else UTC), the assignee hears it is due tomorrow. Done and
 * cancelled issues, agents, and a demo workspace's made-up work are told
 * nothing. Each hourly pass in that
 * window asks again and the dedupe key tells each person once; one that
 * fails is logged and the rest still go.
 */
export async function runIssueDueScan(db: Database, now: Date = new Date()) {
  const { from, to } = nearDays(now);
  const near = await db
    .select({
      id: issues.id,
      workspaceId: issues.workspaceId,
      title: issues.title,
      dueOn: issues.dueOn,
      assigneeId: issues.assigneeId,
      key: projects.key,
      number: issues.number,
      localZone: users.localTimeZone,
      quietZone: users.quietZone,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    // A demo workspace's work is made up: nobody is chased about it.
    .innerJoin(workspaces, and(eq(workspaces.id, issues.workspaceId), eq(workspaces.demo, false)))
    .innerJoin(users, eq(users.id, issues.assigneeId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.userId, users.id),
        eq(workspaceMembers.workspaceId, issues.workspaceId),
        memberNow(),
      ),
    )
    .where(
      and(
        gte(issues.dueOn, from),
        lte(issues.dueOn, to),
        notInArray(issues.status, [...CLOSED_STATUSES]),
        eq(users.kind, 'human'),
      ),
    );

  for (const issue of near) {
    const zone = issue.localZone ?? issue.quietZone ?? 'UTC';
    if (!issue.dueOn || !issue.assigneeId || !isTomorrowMorning(issue.dueOn, zone, now)) continue;
    try {
      await tellAbout(db, { ...issue, dueOn: issue.dueOn, assigneeId: issue.assigneeId });
    } catch (error) {
      log.error('issues.due: one issue failed; the rest go on', { err: error, issueId: issue.id });
    }
  }
}
