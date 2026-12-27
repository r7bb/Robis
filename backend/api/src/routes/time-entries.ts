import {
  type Database,
  issues,
  issueVisibleTo,
  pgErrorCode,
  projects,
  publishEvent,
  recordAudit,
  timeEntries,
  users,
} from '@robis/database';
import {
  can,
  contracts,
  daysAfter,
  isUuid,
  TIME_ENTRIES_SHOWN,
  TIME_EXPORT_DAYS_MAX,
  TIME_EXPORT_MAX,
} from '@robis/shared';
import { and, asc, desc, eq, gte, lte, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { loadProject } from './projects.ts';

/** Exports a person may ask for in a minute. */
const EXPORTS_PER_MINUTE = 10;
/** Entries a person may log in a minute: a few is plenty. */
const LOGS_PER_MINUTE = 20;

/**
 * Time on issues: logged by whoever may edit them, seen by the workspace as
 * the issue is, removed by whoever logged it or an admin.
 */
export async function timeEntryRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  /** The issue, in this workspace on a board the asker may read, or not found. */
  async function issueHere(request: FastifyRequest, issueId: string) {
    const { workspaceId } = currentMembership(request);
    if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
    const [row] = await db
      .select({ id: issues.id })
      .from(issues)
      .where(
        and(
          eq(issues.id, issueId),
          eq(issues.workspaceId, workspaceId),
          issueVisibleTo(currentUser(request).id, issues.id),
        ),
      );
    if (!row) throw ApiError.notFound('Issue not found');
    return row.id;
  }

  /**
   * Tell open boards the issue changed, so its card's logged time follows:
   * the same event an edit sends, ids only.
   */
  async function announce(request: FastifyRequest, issueId: string) {
    const { workspaceId } = currentMembership(request);
    const [row] = await db
      .select({ projectId: issues.projectId })
      .from(issues)
      .where(and(eq(issues.id, issueId), eq(issues.workspaceId, workspaceId)));
    if (!row) return;
    await publishEvent(db, {
      type: 'issue.updated',
      workspaceId,
      projectId: row.projectId,
      issueId,
      actorId: currentUser(request).id,
    });
  }

  /** What the issue's page shows: the latest entries, the total and the asker's part. */
  async function timeOn(issueId: string, me: string) {
    const [entries, [totals]] = await Promise.all([
      db
        .select({
          id: timeEntries.id,
          userId: timeEntries.userId,
          userName: users.name,
          minutes: timeEntries.minutes,
          spentOn: timeEntries.spentOn,
          note: timeEntries.note,
          createdAt: timeEntries.createdAt,
        })
        .from(timeEntries)
        .innerJoin(users, eq(users.id, timeEntries.userId))
        .where(eq(timeEntries.issueId, issueId))
        .orderBy(desc(timeEntries.spentOn), desc(timeEntries.createdAt))
        .limit(TIME_ENTRIES_SHOWN),
      db
        .select({
          total: sql<number>`coalesce(sum(${timeEntries.minutes}), 0)::int`,
          mine: sql<number>`coalesce(sum(${timeEntries.minutes}) filter (where ${timeEntries.userId} = ${me}), 0)::int`,
          count: sql<number>`count(*)::int`,
        })
        .from(timeEntries)
        .where(eq(timeEntries.issueId, issueId)),
    ]);
    return {
      entries,
      totalMinutes: totals?.total ?? 0,
      mineMinutes: totals?.mine ?? 0,
      entryCount: totals?.count ?? 0,
    };
  }

  serve(
    app,
    contracts['time.forIssue'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params }) => {
      const issueId = await issueHere(request, params.issueId);
      return timeOn(issueId, currentUser(request).id);
    },
  );

  serve(
    app,
    contracts['time.log'],
    {
      preHandler: [
        requireAuth,
        rateLimit({ name: 'time-log', limit: LOGS_PER_MINUTE, windowMs: 60_000 }),
        requireMembership(db, 'issue:update'),
      ],
    },
    async (request, { params, body }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const issueId = await issueHere(request, params.issueId);
      // Not ahead of today anywhere on Earth: tomorrow (UTC) at the latest.
      if (body.spentOn > daysAfter(new Date().toISOString().slice(0, 10), 1)) {
        throw ApiError.badRequest('Time can be logged for today or a day gone by', 'future_day');
      }
      await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(timeEntries)
          .values({
            workspaceId,
            issueId,
            userId: user.id,
            minutes: body.minutes,
            spentOn: body.spentOn,
            note: body.note || null,
          })
          .returning({ id: timeEntries.id })
          .catch((error: unknown) => {
            // The issue was deleted a moment ago.
            if (pgErrorCode(error) === '23503') throw ApiError.notFound('Issue not found');
            throw error;
          });
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'issue',
          entityId: issueId,
          eventType: 'issue.time_logged',
          payload: { entryId: row!.id, minutes: body.minutes, spentOn: body.spentOn },
        });
      });
      await announce(request, issueId);
      return timeOn(issueId, user.id);
    },
  );

  serve(
    app,
    contracts['time.forBoard'],
    {
      preHandler: [
        requireAuth,
        rateLimit({ name: 'time-export', limit: EXPORTS_PER_MINUTE, windowMs: 60_000 }),
        requireMembership(db, 'issue:read'),
      ],
    },
    async (request, { params: { projectId }, query: { from, to } }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      if (from > to) throw ApiError.badRequest('The first day comes after the last', 'bad_range');
      if (to > daysAfter(from, TIME_EXPORT_DAYS_MAX - 1)) {
        throw ApiError.badRequest(
          `One export covers ${TIME_EXPORT_DAYS_MAX} days at most`,
          'range_too_long',
        );
      }
      const rows = await db
        .select({
          spentOn: timeEntries.spentOn,
          userName: users.name,
          issueKey: sql<string>`${projects.key} || '-' || ${issues.number}`,
          issueTitle: issues.title,
          minutes: timeEntries.minutes,
          note: timeEntries.note,
        })
        .from(timeEntries)
        .innerJoin(issues, eq(issues.id, timeEntries.issueId))
        .innerJoin(projects, eq(projects.id, issues.projectId))
        .innerJoin(users, eq(users.id, timeEntries.userId))
        .where(
          and(
            eq(timeEntries.workspaceId, workspaceId),
            eq(issues.projectId, project.id),
            gte(timeEntries.spentOn, from),
            lte(timeEntries.spentOn, to),
          ),
        )
        .orderBy(asc(timeEntries.spentOn), asc(timeEntries.createdAt))
        .limit(TIME_EXPORT_MAX + 1);
      return { entries: rows.slice(0, TIME_EXPORT_MAX), truncated: rows.length > TIME_EXPORT_MAX };
    },
  );

  serve(
    app,
    contracts['time.remove'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { entryId } }) => {
      const { workspaceId, role } = currentMembership(request);
      if (!isUuid(entryId)) throw ApiError.notFound('Time entry not found');
      const [entry] = await db
        .select()
        .from(timeEntries)
        .where(
          and(
            eq(timeEntries.id, entryId),
            eq(timeEntries.workspaceId, workspaceId),
            issueVisibleTo(currentUser(request).id, timeEntries.issueId),
          ),
        );
      if (!entry) throw ApiError.notFound('Time entry not found');
      if (entry.userId !== currentUser(request).id && !can(role, 'project:delete')) {
        throw ApiError.forbidden();
      }
      await db.transaction(async (tx) => {
        const gone = await tx
          .delete(timeEntries)
          .where(eq(timeEntries.id, entry.id))
          .returning({ id: timeEntries.id });
        if (gone.length === 0) return;
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'issue',
          entityId: entry.issueId,
          eventType: 'issue.time_removed',
          payload: { entryId: entry.id, minutes: entry.minutes },
        });
      });
      await announce(request, entry.issueId);
      return undefined;
    },
  );
}
