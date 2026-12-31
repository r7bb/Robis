import {
  type Database,
  issues,
  memberNow,
  projectRowVisibleTo,
  projects,
  timeBlocks,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import type { FeedEvent } from '@robis/shared';
import { and, asc, eq, gt, lt, sql } from 'drizzle-orm';

/**
 * The time one person planned on issues (Plan my week), across every
 * workspace they are still in, for their calendar feed when they have
 * asked for it. The same doors as their meetings and due issues: still a
 * member, and nothing from a workspace that requires two-factor until they
 * have it. Only their own blocks: nobody else's plan reaches their feed.
 */

/** More blocks than seven months of planning holds; the soonest are kept. */
const ROWS_READ = 1000;

export type PlannedBlock = {
  id: string;
  key: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  issueId: string;
  workspaceId: string;
  workspaceName: string;
  updatedAt: Date;
};

export async function myPlannedTime(
  db: Database,
  owner: { id: string; hasTwoFactor: boolean },
  span: { from: Date; to: Date },
): Promise<PlannedBlock[]> {
  return (
    db
      .select({
        id: timeBlocks.id,
        key: sql<string>`${projects.key} || '-' || ${issues.number}`,
        title: issues.title,
        startsAt: timeBlocks.startsAt,
        endsAt: timeBlocks.endsAt,
        issueId: timeBlocks.issueId,
        workspaceId: timeBlocks.workspaceId,
        workspaceName: workspaces.name,
        updatedAt: timeBlocks.updatedAt,
      })
      .from(timeBlocks)
      .innerJoin(
        issues,
        and(eq(issues.id, timeBlocks.issueId), eq(issues.workspaceId, timeBlocks.workspaceId)),
      )
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .innerJoin(workspaces, eq(workspaces.id, timeBlocks.workspaceId))
      // Still a member: a plan left behind is no window into a workspace left.
      .innerJoin(
        workspaceMembers,
        and(
          eq(workspaceMembers.workspaceId, timeBlocks.workspaceId),
          eq(workspaceMembers.userId, owner.id),
          memberNow(),
        ),
      )
      .where(
        and(
          eq(timeBlocks.userId, owner.id),
          owner.hasTwoFactor ? undefined : eq(workspaces.requireTwoFactor, false),
          lt(timeBlocks.startsAt, span.to),
          gt(timeBlocks.endsAt, span.from),
          // Not on a private board they have come off (board-access.ts).
          projectRowVisibleTo(owner.id),
        ),
      )
      .orderBy(asc(timeBlocks.startsAt))
      .limit(ROWS_READ)
  );
}

const MINUTE_MS = 60_000;

/** A block as a timed event, titled with the issue's key and title. */
export function plannedEvent(block: PlannedBlock, webOrigin: string): FeedEvent {
  return {
    // One event per block: moving the block moves the event.
    uid: `block-${block.id}@robis`,
    when: {
      start: block.startsAt,
      minutes: Math.round((block.endsAt.getTime() - block.startsAt.getTime()) / MINUTE_MS),
    },
    title: `${block.key} ${block.title}`,
    description: `Time you planned for ${block.key}. In ${block.workspaceName}, on Robis.`,
    url: webOrigin ? `${webOrigin}/workspaces/${block.workspaceId}/issues/${block.issueId}` : null,
    canceled: false,
    updatedAt: block.updatedAt,
  };
}
