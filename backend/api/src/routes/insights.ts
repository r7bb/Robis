import {
  type Database,
  projectRowVisibleTo,
  projects,
  queueStats,
  readInstrument,
  suggestionFeedback,
} from '@robis/database';
import {
  contracts,
  HEALTH_HOURS,
  INSIGHT_MIN_SAMPLE,
  INSIGHT_WEEKS,
  SUGGESTION_DAYS,
} from '@robis/shared';
import { and, asc, count, eq, gte } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { finishedMoves, spansByProject } from '../insights/finished-moves.ts';
import { projectFlow, windowStart } from '../insights/flow.ts';
import { acceptanceOf, readingOf } from '../insights/health.ts';
import { runsTheServer } from '../insights/operators.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';

/**
 * Insights (Phase 6): cycle time and throughput per project, from the
 * `issue.status_changed` events the audit trail already keeps. Nothing is
 * stored; the moves are read and worked out on each request.
 */

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** This workspace's hint answers since a moment, by kind. */
async function hintAnswers(db: Database, workspaceId: string, since: Date) {
  const rows = await db
    .select({ kind: suggestionFeedback.kind, action: suggestionFeedback.action, n: count() })
    .from(suggestionFeedback)
    .where(and(eq(suggestionFeedback.workspaceId, workspaceId), gte(suggestionFeedback.at, since)))
    .groupBy(suggestionFeedback.kind, suggestionFeedback.action);
  const of = (kind: 'duplicate' | 'priority', action: 'accepted' | 'dismissed') =>
    rows.find((row) => row.kind === kind && row.action === action)?.n ?? 0;
  return {
    days: SUGGESTION_DAYS as typeof SUGGESTION_DAYS,
    duplicate: acceptanceOf(of('duplicate', 'accepted'), of('duplicate', 'dismissed')),
    priority: acceptanceOf(of('priority', 'accepted'), of('priority', 'dismissed')),
  };
}

/** The server's queue as it is now, and a day of every instance's timings. */
async function serverHealth(db: Database, since: Date) {
  const [queue, syncLag, fanOut] = await Promise.all([
    queueStats(db),
    readInstrument(db, 'sync_lag', since),
    readInstrument(db, 'fanout_latency', since),
  ]);
  return {
    queue: {
      due: queue.due,
      oldestDueSeconds: queue.due === 0 ? null : queue.oldestDueSeconds,
      deadLetters: queue.dead,
    },
    syncLag: readingOf(syncLag),
    fanOut: readingOf(fanOut),
  };
}

/**
 * System health (Phase 6), from real instruments: a month of this
 * workspace's hint answers and, for the server's operators only, its job
 * queue and a day of the timings every instance records.
 */
async function healthOf(db: Database, workspaceId: string, operator: boolean, now: Date) {
  const since = new Date(now.getTime() - HEALTH_HOURS * HOUR_MS);
  const [server, suggestions] = await Promise.all([
    operator ? serverHealth(db, since) : null,
    hintAnswers(db, workspaceId, new Date(now.getTime() - SUGGESTION_DAYS * DAY_MS)),
  ]);
  return {
    since: since.toISOString(),
    hours: HEALTH_HOURS as typeof HEALTH_HOURS,
    minSample: INSIGHT_MIN_SAMPLE as typeof INSIGHT_MIN_SAMPLE,
    server,
    suggestions,
  };
}

export async function insightRoutes(
  app: FastifyInstance,
  opts: { db: Database; operators: readonly string[] },
) {
  const { db, operators } = opts;

  serve(
    app,
    contracts['insights.flow'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      const now = new Date();
      const since = windowStart(now);
      const [active, rows] = await Promise.all([
        db
          .select({ id: projects.id, key: projects.key, name: projects.name })
          .from(projects)
          .where(
            and(
              eq(projects.workspaceId, workspaceId),
              eq(projects.archived, false),
              // A private board the viewer is not on has no figures here.
              projectRowVisibleTo(currentUser(request).id),
            ),
          )
          .orderBy(asc(projects.name)),
        finishedMoves(db, workspaceId, currentUser(request).id, since),
      ]);
      const spans = spansByProject(rows, request.log);
      const flows = active.map((project) => ({
        ...project,
        ...projectFlow(spans.get(project.id) ?? [], now),
      }));
      // The busiest first; a tie keeps the alphabetical order above.
      flows.sort((a, b) => b.finished - a.finished);
      return {
        since: since.toISOString(),
        weeks: INSIGHT_WEEKS as typeof INSIGHT_WEEKS,
        minSample: INSIGHT_MIN_SAMPLE as typeof INSIGHT_MIN_SAMPLE,
        projects: flows,
      };
    },
  );

  serve(
    app,
    contracts['insights.health'],
    { preHandler: [requireAuth, requireMembership(db, 'health:read')] },
    async (request) => {
      const operator = await runsTheServer(db, operators, currentUser(request).id);
      return healthOf(db, currentMembership(request).workspaceId, operator, new Date());
    },
  );
}
