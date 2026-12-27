import { auditEvents, type Database, issues, projectRowVisibleTo, projects } from '@robis/database';
import { contracts, INSIGHT_MIN_SAMPLE, percentile, TRIAGE_INSIGHT_DAYS } from '@robis/shared';
import { and, asc, count, eq, gte, inArray, isNotNull, min } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MEDIAN = 50;

/** Each decision's kind, by the event it records. */
const DECISIONS = {
  'issue.triage_accepted': 'accepted',
  'issue.triage_declined': 'declined',
  'issue.triage_duplicate': 'copies',
} as const;
type Decision = (typeof DECISIONS)[keyof typeof DECISIONS];

const hours = (ms: number) => Math.round((ms / HOUR_MS) * 10) / 10;

/**
 * Triage on Insights: for each board that uses it, the last thirty days'
 * decisions by kind, the middle wait from arrival to decision (an issue
 * arrives in triage as it is filed), and what waits now with the longest
 * wait. Read from the trail and the issues; nothing is counted twice, since
 * an issue leaves triage once.
 */
export async function triageInsightRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['insights.triage'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      const now = Date.now();
      const since = new Date(now - TRIAGE_INSIGHT_DAYS * DAY_MS);

      const [decided, waiting] = await Promise.all([
        db
          .select({
            projectId: issues.projectId,
            kind: auditEvents.eventType,
            filedAt: issues.createdAt,
            decidedAt: auditEvents.createdAt,
          })
          .from(auditEvents)
          .innerJoin(
            issues,
            and(eq(issues.id, auditEvents.entityId), eq(issues.workspaceId, workspaceId)),
          )
          .where(
            and(
              eq(auditEvents.workspaceId, workspaceId),
              inArray(auditEvents.eventType, Object.keys(DECISIONS)),
              gte(auditEvents.createdAt, since),
            ),
          ),
        db
          .select({
            projectId: issues.projectId,
            waiting: count(),
            oldest: min(issues.triageEnteredAt),
          })
          .from(issues)
          .where(and(eq(issues.workspaceId, workspaceId), isNotNull(issues.triageEnteredAt)))
          .groupBy(issues.projectId),
      ]);

      const used = new Set([
        ...decided.map((row) => row.projectId),
        ...waiting.map((row) => row.projectId),
      ]);
      // Every active board that uses triage now, or did in the window.
      const boards = (
        await db
          .select({ id: projects.id, name: projects.name, on: projects.triageEnabled })
          .from(projects)
          .where(
            and(
              eq(projects.workspaceId, workspaceId),
              eq(projects.archived, false),
              // Only boards the reader may read: a private one is not named or counted.
              projectRowVisibleTo(currentUser(request).id),
            ),
          )
          .orderBy(asc(projects.name))
      ).filter((board) => board.on || used.has(board.id));

      return {
        days: TRIAGE_INSIGHT_DAYS as typeof TRIAGE_INSIGHT_DAYS,
        minSample: INSIGHT_MIN_SAMPLE as typeof INSIGHT_MIN_SAMPLE,
        projects: boards.map(({ on: _on, ...board }) => {
          const mine = decided.filter((row) => row.projectId === board.id);
          const tally = (kind: Decision) =>
            mine.filter((row) => DECISIONS[row.kind as keyof typeof DECISIONS] === kind).length;
          const waits = mine.map((row) => row.decidedAt.getTime() - row.filedAt.getTime());
          const open = waiting.find((row) => row.projectId === board.id);
          return {
            ...board,
            accepted: tally('accepted'),
            declined: tally('declined'),
            copies: tally('copies'),
            medianHours:
              waits.length >= INSIGHT_MIN_SAMPLE ? hours(percentile(waits, MEDIAN)) : null,
            waiting: open?.waiting ?? 0,
            oldestWaitingHours: open?.oldest ? hours(now - new Date(open.oldest).getTime()) : null,
          };
        }),
      };
    },
  );
}
