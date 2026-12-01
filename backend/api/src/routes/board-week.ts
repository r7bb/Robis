import { type Database, issueBlocks, issues, projects, timeEntries } from '@robis/database';
import { contracts } from '@robis/shared';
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
import { currentMembership, requireAuth, requireMembership } from '../plugins/authz.ts';

/** How many issues of each list an answer names; the rest are counted. */
const LISTED = 5;
const WINDOW_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const CLOSED = ['DONE', 'CANCELED'] as const;
const blocker = alias(issues, 'blocker');

type Listed = { id: string; key: string; title: string; dueOn: string | null };
type Group = { count: number; issues: Listed[] };

/** The day `days` before `day`, both `YYYY-MM-DD`. */
const daysBefore = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - days * DAY_MS).toISOString().slice(0, 10);

/**
 * Each board's week, for Sapha's "how was the week on Web": over the seven
 * days ending today (the asker's calendar day), what was finished, what is
 * still open past a due day that fell in them, what waits on unfinished
 * work, and how much was filed. Boards not archived; issues not waiting in
 * triage; nothing about any one person.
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
      const from = daysBefore(today, WINDOW_DAYS - 1);
      const since = new Date(Date.now() - WINDOW_DAYS * DAY_MS);
      const onBoard = and(
        eq(issues.workspaceId, workspaceId),
        eq(projects.archived, false),
        isNull(issues.triageEnteredAt),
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
                    and(
                      eq(issueBlocks.blockedId, issues.id),
                      notInArray(blocker.status, [...CLOSED]),
                    ),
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
          .where(and(eq(projects.workspaceId, workspaceId), eq(projects.archived, false)))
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
      return {
        boards: boards
          .map((board) => ({
            projectId: board.id,
            projectName: board.name,
            projectKey: board.key,
            shipped: group(shipped, board.id),
            slipped: group(slipped, board.id),
            blocked: group(blocked, board.id),
            filed: filedOn.get(board.id) ?? 0,
            loggedMinutes: loggedOn.get(board.id) ?? 0,
          }))
          .filter(
            (b) =>
              b.shipped.count + b.slipped.count + b.blocked.count + b.filed + b.loggedMinutes > 0,
          ),
      };
    },
  );
}
