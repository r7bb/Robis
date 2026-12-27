import {
  boardVisibleTo,
  type Database,
  issueBlocks,
  issues,
  projectRowVisibleTo,
  projects,
} from '@robis/database';
import { CLOSED_STATUSES, contracts } from '@robis/shared';
import { and, asc, desc, eq, gte, inArray, notInArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';

/** Done or called off: nothing to do today. */
const CLOSED = CLOSED_STATUSES;
/** More than a day can hold; the page shows the first of each group. */
const LISTED = 100;
/** A standup's lists: enough for a day's work, short enough to read out. */
const STANDUP_LISTED = 15;
/** How far back "since yesterday" may reach: a long weekend, a short holiday. */
const STANDUP_DAYS_MAX = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const blocker = alias(issues, 'blocker');
const blockerProject = alias(projects, 'blocker_project');

/**
 * Today: your open issues here, soonest due first (no due day last), then
 * by priority, for the page to group. Only yours, only in this workspace.
 */
export async function todayRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['today.mine'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const rows = await db
        .select({
          id: issues.id,
          key: sql<string>`${projects.key} || '-' || ${issues.number}`,
          title: issues.title,
          status: issues.status,
          priority: issues.priority,
          dueOn: issues.dueOn,
          projectId: issues.projectId,
          projectName: projects.name,
        })
        .from(issues)
        .innerJoin(projects, eq(projects.id, issues.projectId))
        .where(
          and(
            eq(issues.workspaceId, workspaceId),
            eq(issues.assigneeId, user.id),
            notInArray(issues.status, [...CLOSED]),
            eq(projects.archived, false),
            // Not on a private board they have come off.
            projectRowVisibleTo(user.id),
          ),
        )
        .orderBy(
          sql`${issues.dueOn} asc nulls last`,
          desc(
            sql`array_position(array['NONE','LOW','MEDIUM','HIGH','URGENT'], ${issues.priority}::text)`,
          ),
          asc(issues.number),
        )
        .limit(LISTED);
      return { issues: rows };
    },
  );

  /*
   * The standup: what was finished since `since` (at most a week back, so a
   * standup never becomes a history), what is under way, and what waits on
   * work not yet done, naming each blocker by key.
   */
  serve(
    app,
    contracts['today.standup'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { query }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const floor = Date.now() - STANDUP_DAYS_MAX * DAY_MS;
      const since = new Date(Math.max(new Date(query.since).getTime(), floor));
      const mine = and(
        eq(issues.workspaceId, workspaceId),
        eq(issues.assigneeId, user.id),
        eq(projects.archived, false),
        projectRowVisibleTo(user.id),
      );
      const listed = {
        id: issues.id,
        key: sql<string>`${projects.key} || '-' || ${issues.number}`,
        title: issues.title,
      };
      const [done, doing, open] = await Promise.all([
        db
          .select(listed)
          .from(issues)
          .innerJoin(projects, eq(projects.id, issues.projectId))
          .where(and(mine, eq(issues.status, 'DONE'), gte(issues.completedAt, since)))
          .orderBy(asc(issues.completedAt))
          .limit(STANDUP_LISTED),
        db
          .select(listed)
          .from(issues)
          .innerJoin(projects, eq(projects.id, issues.projectId))
          .where(and(mine, inArray(issues.status, ['IN_PROGRESS', 'IN_REVIEW'])))
          .orderBy(desc(issues.updatedAt))
          .limit(STANDUP_LISTED),
        db
          .select({
            ...listed,
            blockerKey: sql<string>`${blockerProject.key} || '-' || ${blocker.number}`,
          })
          .from(issues)
          .innerJoin(projects, eq(projects.id, issues.projectId))
          .innerJoin(issueBlocks, eq(issueBlocks.blockedId, issues.id))
          .innerJoin(blocker, eq(blocker.id, issueBlocks.blockerId))
          .innerJoin(blockerProject, eq(blockerProject.id, blocker.projectId))
          .where(
            and(
              mine,
              notInArray(issues.status, [...CLOSED]),
              notInArray(blocker.status, [...CLOSED]),
              // A blocker on a private board they are not on is not named.
              boardVisibleTo(user.id, blocker.projectId),
            ),
          )
          .orderBy(asc(issues.number))
          .limit(STANDUP_LISTED * 3),
      ]);
      const blocked = new Map<
        string,
        { id: string; key: string; title: string; waitingOn: string[] }
      >();
      for (const row of open) {
        const entry = blocked.get(row.id) ?? {
          id: row.id,
          key: row.key,
          title: row.title,
          waitingOn: [],
        };
        entry.waitingOn.push(row.blockerKey);
        blocked.set(row.id, entry);
      }
      return { done, doing, blocked: [...blocked.values()].slice(0, STANDUP_LISTED) };
    },
  );
}
