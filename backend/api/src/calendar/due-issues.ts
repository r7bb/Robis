import {
  type Database,
  issues,
  memberNow,
  projectRowVisibleTo,
  projects,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { CLOSED_STATUSES, type FeedEvent } from '@robis/shared';
import { and, asc, eq, gte, isNull, lte, notInArray, sql } from 'drizzle-orm';

/**
 * One person's open issues with a due day, across every workspace they are
 * still in, for their calendar feed when they have asked for them. The
 * same doors as their meetings: still a member, and nothing from a
 * workspace that requires two-factor until they have it. Done and
 * cancelled issues, archived boards and issues still in triage are left
 * out, so an issue leaves the calendar when it is finished.
 */

/** More than anyone has due in seven months; the soonest are kept. */
const ROWS_READ = 500;

export type DueIssue = {
  id: string;
  key: string;
  title: string;
  dueOn: string;
  workspaceId: string;
  workspaceName: string;
  updatedAt: Date;
};

export async function myDueIssues(
  db: Database,
  owner: { id: string; hasTwoFactor: boolean },
  days: { from: string; to: string },
): Promise<DueIssue[]> {
  return (
    db
      .select({
        id: issues.id,
        key: sql<string>`${projects.key} || '-' || ${issues.number}`,
        title: issues.title,
        dueOn: sql<string>`${issues.dueOn}::text`,
        workspaceId: issues.workspaceId,
        workspaceName: workspaces.name,
        updatedAt: issues.updatedAt,
      })
      .from(issues)
      .innerJoin(projects, and(eq(projects.id, issues.projectId), eq(projects.archived, false)))
      .innerJoin(workspaces, eq(workspaces.id, issues.workspaceId))
      // Still a member: an old assignment is no window into a workspace left.
      .innerJoin(
        workspaceMembers,
        and(
          eq(workspaceMembers.workspaceId, issues.workspaceId),
          eq(workspaceMembers.userId, owner.id),
          memberNow(),
        ),
      )
      .where(
        and(
          eq(issues.assigneeId, owner.id),
          owner.hasTwoFactor ? undefined : eq(workspaces.requireTwoFactor, false),
          notInArray(issues.status, [...CLOSED_STATUSES]),
          isNull(issues.triageEnteredAt),
          gte(issues.dueOn, days.from),
          lte(issues.dueOn, days.to),
          // Not from a private board they have come off (board-access.ts).
          projectRowVisibleTo(owner.id),
        ),
      )
      .orderBy(asc(issues.dueOn), asc(issues.number))
      .limit(ROWS_READ)
  );
}

/** An issue as an all-day event on the day it is due. */
export function dueEvent(issue: DueIssue, webOrigin: string): FeedEvent {
  return {
    // One event per issue: moving the due day moves the event.
    uid: `issue-${issue.id}-due@robis`,
    when: { day: issue.dueOn },
    title: `Due: ${issue.key} ${issue.title}`,
    description: `${issue.key} is due. In ${issue.workspaceName}, on Robis.`,
    url: webOrigin ? `${webOrigin}/workspaces/${issue.workspaceId}/issues/${issue.id}` : null,
    canceled: false,
    updatedAt: issue.updatedAt,
  };
}
