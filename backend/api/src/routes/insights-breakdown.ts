import {
  type Database,
  issueLabels,
  issues,
  labels,
  projectRowVisibleTo,
  projects,
  users,
} from '@robis/database';
import {
  BREAKDOWN_PERIOD_WEEKS,
  type BreakdownSlice,
  CLOSED_STATUSES,
  contracts,
  INSIGHT_MIN_SAMPLE,
} from '@robis/shared';
import { and, eq, gte, isNull, notInArray, type SQL } from 'drizzle-orm';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { breakdownOf, type SliceEntry } from '../insights/breakdown.ts';
import { finishedMoves, roughlySince, spansByIssue } from '../insights/finished-moves.ts';
import { cycleSeconds, WEEK_MS } from '../insights/flow.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';

/**
 * Break it down (Insights): open work, finished work or cycle time by
 * label, priority, person or board. Finished work and its cycle time come
 * from the same reading of the audit trail as the flow figures, so the two
 * never disagree on what was finished or when it started.
 */

/** Active boards only, as the flow figures have it. */
const activeBoard = and(eq(projects.id, issues.projectId), eq(projects.archived, false));

/**
 * Each issue in `scope` with the slice it falls in: one row per label it
 * carries, or one with a null key where it has none. Every query keeps to
 * the workspace through `scope`, and a label only counts if it is the
 * workspace's own.
 */
async function sliceEntries(
  db: Database,
  slice: BreakdownSlice,
  scope: SQL | undefined,
): Promise<SliceEntry[]> {
  switch (slice) {
    case 'label':
      return db
        .select({ issueId: issues.id, key: labels.id, name: labels.name })
        .from(issues)
        .innerJoin(projects, activeBoard)
        .leftJoin(issueLabels, eq(issueLabels.issueId, issues.id))
        .leftJoin(
          labels,
          and(eq(labels.id, issueLabels.labelId), eq(labels.workspaceId, issues.workspaceId)),
        )
        .where(scope);
    case 'assignee':
      return db
        .select({ issueId: issues.id, key: users.id, name: users.name })
        .from(issues)
        .innerJoin(projects, activeBoard)
        .leftJoin(users, eq(users.id, issues.assigneeId))
        .where(scope);
    case 'board':
      return db
        .select({ issueId: issues.id, key: projects.id, name: projects.name })
        .from(issues)
        .innerJoin(projects, activeBoard)
        .where(scope);
    case 'priority': {
      const rows = await db
        .select({ issueId: issues.id, priority: issues.priority })
        .from(issues)
        .innerJoin(projects, activeBoard)
        .where(scope);
      return rows.map(({ issueId, priority }) => ({
        issueId,
        key: priority === 'NONE' ? null : priority,
        name: null,
      }));
    }
  }
}

/** Open as the board has it: not closed, and not waiting in triage. */
async function openBreakdown(db: Database, slice: BreakdownSlice, mine: SQL | undefined) {
  const open = and(
    mine,
    notInArray(issues.status, [...CLOSED_STATUSES]),
    isNull(issues.triageEnteredAt),
  );
  return breakdownOf(await sliceEntries(db, slice, open), 'open');
}

type Asked = {
  workspaceId: string;
  viewerId: string;
  measure: 'done' | 'cycle';
  slice: BreakdownSlice;
  since: Date;
  projectId: string | undefined;
  mine: SQL | undefined;
};

/**
 * Finished in the period, or its cycle time: roughly finished first, by
 * `completed_at`; the trail then says exactly, with the flow figures' edge
 * (after, not at) and their start.
 */
async function finishedBreakdown(db: Database, asked: Asked, log: FastifyBaseLogger) {
  const { workspaceId, viewerId, measure, slice, since, projectId, mine } = asked;
  const finished = and(
    mine,
    eq(issues.status, 'DONE'),
    gte(issues.completedAt, roughlySince(since)),
  );
  const [moves, entries] = await Promise.all([
    finishedMoves(db, workspaceId, viewerId, since, projectId),
    sliceEntries(db, slice, finished),
  ]);
  const inPeriod = new Set<string>();
  const seconds = new Map<string, number>();
  for (const [issueId, { span }] of spansByIssue(moves, log)) {
    if (span.doneAt.getTime() <= since.getTime()) continue;
    inPeriod.add(issueId);
    const taken = cycleSeconds(span);
    if (taken !== null) seconds.set(issueId, taken);
  }
  return breakdownOf(
    entries.filter((entry) => inPeriod.has(entry.issueId)),
    measure,
    seconds,
  );
}

export async function insightBreakdownRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['insights.breakdown'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { query }) => {
      const { workspaceId } = currentMembership(request);
      const viewerId = currentUser(request).id;
      const { measure, slice, period, projectId } = query;
      const weeks = BREAKDOWN_PERIOD_WEEKS[period];
      const since = new Date(Date.now() - weeks * WEEK_MS);
      const mine = and(
        eq(issues.workspaceId, workspaceId),
        projectId === undefined ? undefined : eq(issues.projectId, projectId),
        // Every slice joins the board: one the viewer may not read counts for nothing.
        projectRowVisibleTo(viewerId),
      );
      const breakdown =
        measure === 'open'
          ? await openBreakdown(db, slice, mine)
          : await finishedBreakdown(
              db,
              { workspaceId, viewerId, measure, slice, since, projectId, mine },
              request.log,
            );
      return {
        measure,
        slice,
        since: since.toISOString(),
        weeks,
        minSample: INSIGHT_MIN_SAMPLE as typeof INSIGHT_MIN_SAMPLE,
        ...breakdown,
      };
    },
  );
}
