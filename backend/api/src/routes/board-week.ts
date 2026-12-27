import {
  type Database,
  issueBlocks,
  issues,
  projectRowVisibleTo,
  projects,
  timeEntries,
} from '@robis/database';
import { CLOSED_STATUSES, contracts } from '@robis/shared';
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gte,
  isNotNull,
  isNull,
  lt,
  lte,
  notInArray,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';

/** How many issues of each list an answer names; the rest are counted. */
const LISTED = 5;
const WINDOW_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const CLOSED = CLOSED_STATUSES;
const blocker = alias(issues, 'blocker');

type Listed = { id: string; key: string; title: string; dueOn: string | null };
type Group = { count: number; issues: Listed[] };

/** The day `days` before `day`, both `YYYY-MM-DD`. */
const daysBefore = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - days * DAY_MS).toISOString().slice(0, 10);

/**
 * Each board's week over the seven days ending `today` (a calendar day):
 * what was finished, what is still open past a due day that fell in them,
 * what waits on unfinished work, how much was filed and how much time was
 * logged. Boards not archived, every one of them, quiet or not; issues not
 * waiting in triage; nothing about any one person. One board's alone with
 * `projectId`.
 */
export async function weeksOfBoards(
  db: Database,
  workspaceId: string,
  options: { today: string; now?: Date; projectId?: string; viewerId?: string },
) {
  const { today, projectId } = options;
  const from = daysBefore(today, WINDOW_DAYS - 1);
  const since = new Date((options.now ?? new Date()).getTime() - WINDOW_DAYS * DAY_MS);
  const onBoard = and(
    eq(issues.workspaceId, workspaceId),
    eq(projects.archived, false),
    isNull(issues.triageEnteredAt),
    projectId ? eq(issues.projectId, projectId) : undefined,
  );
  const fields = {
    projectId: issues.projectId,
    id: issues.id,
    key: sql<string>`${projects.key} || '-' || ${issues.number}`,
    title: issues.title,
    dueOn: issues.dueOn,
  };
  const base = () =>
    db.select(fields).from(issues).innerJoin(projects, eq(projects.id, issues.projectId));
  const [shipped, slipped, blocked, filed, boards, logged] = await Promise.all([
    base()
      .where(and(onBoard, eq(issues.status, 'DONE'), gte(issues.completedAt, since)))
      .orderBy(desc(issues.completedAt)),
    base()
      .where(
        and(
          onBoard,
          notInArray(issues.status, [...CLOSED]),
          isNotNull(issues.dueOn),
          gte(issues.dueOn, from),
          lt(issues.dueOn, today),
        ),
      )
      .orderBy(asc(issues.dueOn)),
    base()
      .where(
        and(
          onBoard,
          notInArray(issues.status, [...CLOSED]),
          exists(
            db
              .select({ one: sql`1` })
              .from(issueBlocks)
              .innerJoin(blocker, eq(blocker.id, issueBlocks.blockerId))
              .where(
                and(eq(issueBlocks.blockedId, issues.id), notInArray(blocker.status, [...CLOSED])),
              ),
          ),
        ),
      )
      .orderBy(asc(issues.number)),
    db
      .select({ projectId: issues.projectId, count: sql<number>`count(*)::int` })
      .from(issues)
      .innerJoin(projects, eq(projects.id, issues.projectId))
      // Not what triage turned away: a copy or a decline was asked, not filed.
      .where(
        and(
          onBoard,
          gte(issues.createdAt, since),
          isNull(issues.duplicateOfId),
          isNull(issues.triageDeclinedReason),
        ),
      )
      .groupBy(issues.projectId),
    db
      .select({ id: projects.id, name: projects.name, key: projects.key })
      .from(projects)
      .where(
        and(
          eq(projects.workspaceId, workspaceId),
          eq(projects.archived, false),
          projectId ? eq(projects.id, projectId) : undefined,
          // Asked for a person: only the boards they may read (board-access.ts).
          // Every other list is grouped under these boards, so it follows.
          options.viewerId ? projectRowVisibleTo(options.viewerId) : undefined,
        ),
      )
      .orderBy(asc(projects.name)),
    db
      .select({
        projectId: issues.projectId,
        minutes: sql<number>`sum(${timeEntries.minutes})::int`,
      })
      .from(timeEntries)
      .innerJoin(issues, eq(issues.id, timeEntries.issueId))
      .where(
        and(
          eq(timeEntries.workspaceId, workspaceId),
          projectId ? eq(issues.projectId, projectId) : undefined,
          gte(timeEntries.spentOn, from),
          lte(timeEntries.spentOn, today),
        ),
      )
      .groupBy(issues.projectId),
  ]);
  const group = (rows: readonly (Listed & { projectId: string })[], projectId: string) => {
    const mine = rows.filter((row) => row.projectId === projectId);
    return {
      count: mine.length,
      issues: mine.slice(0, LISTED).map(({ projectId: _p, ...issue }) => issue),
    } satisfies Group;
  };
  const filedOn = new Map(filed.map((row) => [row.projectId, row.count]));
  const loggedOn = new Map(logged.map((row) => [row.projectId, row.minutes]));
  return boards.map((board) => ({
    projectId: board.id,
    projectName: board.name,
    projectKey: board.key,
    shipped: group(shipped, board.id),
    slipped: group(slipped, board.id),
    blocked: group(blocked, board.id),
    filed: filedOn.get(board.id) ?? 0,
    loggedMinutes: loggedOn.get(board.id) ?? 0,
  }));
}

/**
 * Each board's week, for Sapha's "how was the week on Web", to the asker's
 * calendar day. Boards with nothing to say are left out.
 */
export async function boardWeekRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['boards.week'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { query }) => {
      const { workspaceId } = currentMembership(request);
      const today = query.today ?? new Date().toISOString().slice(0, 10);
      const boards = await weeksOfBoards(db, workspaceId, {
        today,
        viewerId: currentUser(request).id,
      });
      return {
        boards: boards.filter(
          (b) =>
            b.shipped.count + b.slipped.count + b.blocked.count + b.filed + b.loggedMinutes > 0,
        ),
      };
    },
  );
}
