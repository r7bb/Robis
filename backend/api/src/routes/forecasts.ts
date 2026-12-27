import {
  boardVisibleTo,
  cycles,
  type Database,
  issues,
  mayReadBoard,
  projects,
  releases,
} from '@robis/database';
import {
  CLOSED_STATUSES,
  contracts,
  FORECAST_MIN_WEEKS,
  FORECAST_TRIALS,
  FORECAST_WEEKS,
  isTimeZone,
  isUuid,
} from '@robis/shared';
import { and, asc, eq, gt, inArray, notInArray, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  forecast,
  historyWeeks,
  seededRandom,
  seedOf,
  throughputSeries,
  WEEK_MS,
  weeksWithDone,
} from '../insights/forecast.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { todayIn } from './cycle-burnup.ts';

/**
 * Forecasts for a release and for a cycle: when their open issues are
 * likely to be done, from how many issues their boards finished each week.
 * Worked out on each request from at most a dozen grouped rows; nothing is
 * stored. The rules are in `insights/forecast.ts`.
 */

/** Each forecast plays out two thousand futures; a page asks for one or two at a time. */
const FORECASTS_PER_MINUTE = 60;

const OPEN = notInArray(issues.status, [...CLOSED_STATUSES]);

type Subject = {
  workspaceId: string;
  /** Seeds the run with the day, so a forecast is the same all day. */
  id: string;
  remaining: number;
  projectIds: string[];
  by: string | null;
  zone: string;
};

/** The weeks of history for these boards, oldest first, and when they start. */
async function historyOf(db: Database, workspaceId: string, projectIds: string[], now: Date) {
  if (projectIds.length === 0) return { since: now, throughput: [] as number[], boards: [] };
  const windowStart = new Date(now.getTime() - FORECAST_WEEKS * WEEK_MS);
  const boards = await db
    .select({ name: projects.name, createdAt: projects.createdAt })
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), inArray(projects.id, projectIds)))
    .orderBy(asc(projects.name));
  const weeksAgo = sql<number>`floor(extract(epoch from (${now.toISOString()}::timestamptz - ${issues.completedAt})) / ${sql.raw(String(WEEK_MS / 1000))})::int`;
  // On the partial index of done issues by workspace and finish: at most twelve rows.
  const rows = await db
    .select({
      weeksAgo,
      count: sql<number>`count(*)::int`,
      first: sql<string>`min(${issues.completedAt})`,
    })
    .from(issues)
    .where(
      and(
        eq(issues.workspaceId, workspaceId),
        eq(issues.status, 'DONE'),
        gt(issues.completedAt, windowStart),
        inArray(issues.projectId, projectIds),
      ),
    )
    .groupBy(sql`1`);
  // From the board's first day, or its first finish here if that came
  // earlier (work brought in from elsewhere), but never before the window.
  const starts = [
    ...boards.map((b) => b.createdAt.getTime()),
    ...rows.map((r) => new Date(r.first).getTime()),
  ];
  const began = new Date(Math.max(windowStart.getTime(), Math.min(...starts)));
  const weeks = historyWeeks(began, now);
  return {
    since: new Date(now.getTime() - weeks * WEEK_MS),
    throughput: throughputSeries(rows, weeks),
    boards: boards.map((b) => b.name),
  };
}

async function forecastFor(db: Database, subject: Subject) {
  const now = new Date();
  const today = todayIn(subject.zone);
  const history = await historyOf(db, subject.workspaceId, subject.projectIds, now);
  const outcome = forecast({
    remaining: subject.remaining,
    throughput: history.throughput,
    today,
    by: subject.by,
    random: seededRandom(seedOf(`${subject.id}:${today}`)),
  });
  return {
    forecast: {
      today,
      remaining: subject.remaining,
      ...outcome,
      by: subject.by,
      trials: FORECAST_TRIALS as typeof FORECAST_TRIALS,
      history: {
        since: history.since,
        throughput: history.throughput,
        weeksWithDone: weeksWithDone(history.throughput),
        minWeeks: FORECAST_MIN_WEEKS as typeof FORECAST_MIN_WEEKS,
        boards: history.boards,
      },
    },
  };
}

function zoneOf(timeZone: string | undefined): string {
  const zone = timeZone ?? 'UTC';
  if (!isTimeZone(zone)) throw ApiError.badRequest('That is not a time zone', 'bad_time_zone');
  return zone;
}

/** Open issues per board for these conditions. */
function openByBoard(db: Database, where: ReturnType<typeof and>) {
  return db
    .select({ projectId: issues.projectId, count: sql<number>`count(*)::int` })
    .from(issues)
    .where(and(where, OPEN))
    .groupBy(issues.projectId);
}

export async function forecastRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const preHandler = [
    requireAuth,
    requireMembership(db, 'issue:read'),
    rateLimit({ name: 'forecast', limit: FORECASTS_PER_MINUTE, windowMs: 60_000 }),
  ];

  serve(
    app,
    contracts['releases.forecast'],
    { preHandler },
    async (request, { params: { releaseId }, query }) => {
      const { workspaceId } = currentMembership(request);
      const zone = zoneOf(query.timeZone);
      if (!isUuid(releaseId)) throw ApiError.notFound('Release not found');
      const [release] = await db
        .select({ targetOn: releases.targetOn })
        .from(releases)
        .where(and(eq(releases.id, releaseId), eq(releases.workspaceId, workspaceId)));
      if (!release) throw ApiError.notFound('Release not found');
      // A release spans boards: only those the viewer may read count (board-access.ts).
      const open = await openByBoard(
        db,
        and(
          eq(issues.workspaceId, workspaceId),
          eq(issues.releaseId, releaseId),
          boardVisibleTo(currentUser(request).id, issues.projectId),
        ),
      );
      return forecastFor(db, {
        workspaceId,
        id: releaseId,
        remaining: open.reduce((sum, row) => sum + row.count, 0),
        projectIds: open.map((row) => row.projectId),
        by: release.targetOn,
        zone,
      });
    },
  );

  serve(
    app,
    contracts['cycles.forecast'],
    { preHandler },
    async (request, { params: { cycleId }, query }) => {
      const { workspaceId } = currentMembership(request);
      const zone = zoneOf(query.timeZone);
      if (!isUuid(cycleId)) throw ApiError.notFound('Cycle not found');
      const [cycle] = await db
        .select({ projectId: cycles.projectId, endsOn: cycles.endsOn })
        .from(cycles)
        .where(and(eq(cycles.id, cycleId), eq(cycles.workspaceId, workspaceId)));
      // A cycle is its board's: on a private board the viewer is not on, it is not there.
      if (
        !cycle ||
        !(await mayReadBoard(db, workspaceId, cycle.projectId, currentUser(request).id))
      ) {
        throw ApiError.notFound('Cycle not found');
      }
      const open = await openByBoard(
        db,
        and(eq(issues.workspaceId, workspaceId), eq(issues.cycleId, cycleId)),
      );
      return forecastFor(db, {
        workspaceId,
        id: cycleId,
        remaining: open.reduce((sum, row) => sum + row.count, 0),
        // The cycle's own board, whose pace it runs at.
        projectIds: [cycle.projectId],
        by: cycle.endsOn,
        zone,
      });
    },
  );
}
