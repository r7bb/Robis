import {
  type Database,
  issueStars,
  issues,
  issueVisibleTo,
  issueWatchers,
  projectRowVisibleTo,
  projects,
} from '@robis/database';
import { contracts, isUuid, STARS_MAX } from '@robis/shared';
import { and, count, desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** An issue in this workspace; not found otherwise, never forbidden. */
async function issueIn(db: Database, workspaceId: string, issueId: string, viewerId: string) {
  if (!isUuid(issueId)) throw ApiError.notFound('Issue not found');
  const [row] = await db
    .select({ id: issues.id })
    .from(issues)
    .where(
      and(
        eq(issues.id, issueId),
        eq(issues.workspaceId, workspaceId),
        // A private board they are not on: the same as no issue.
        issueVisibleTo(viewerId, issues.id),
      ),
    )
    .limit(1);
  if (!row) throw ApiError.notFound('Issue not found');
  return row;
}

/**
 * Stars: issues a person keeps within reach in their sidebar. Theirs alone,
 * so nothing is announced to anyone else; whoever can read an issue may
 * star it.
 */
/** Stars and watches one person may set or take off in a minute. */
const MARKS_PER_MINUTE = 60;

export async function starRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const markLimit = rateLimit({ name: 'issue-marks', limit: MARKS_PER_MINUTE, windowMs: 60_000 });

  serve(
    app,
    contracts['stars.list'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      const rows = await db
        .select({
          issueId: issues.id,
          projectKey: projects.key,
          number: issues.number,
          title: issues.title,
          status: issues.status,
        })
        .from(issueStars)
        .innerJoin(issues, eq(issues.id, issueStars.issueId))
        .innerJoin(projects, eq(projects.id, issues.projectId))
        .where(
          and(
            eq(issueStars.userId, currentUser(request).id),
            eq(issueStars.workspaceId, workspaceId),
            eq(issues.workspaceId, workspaceId),
            projectRowVisibleTo(currentUser(request).id),
          ),
        )
        .orderBy(desc(issueStars.createdAt))
        .limit(STARS_MAX);
      return {
        stars: rows.map(({ projectKey, number, ...row }) => ({
          ...row,
          key: `${projectKey}-${number}`,
        })),
      };
    },
  );

  serve(
    app,
    contracts['stars.add'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read'), markLimit] },
    async (request, { params: { issueId } }) => {
      const { workspaceId } = currentMembership(request);
      const userId = currentUser(request).id;
      const issue = await issueIn(db, workspaceId, issueId, currentUser(request).id);
      const [kept] = await db
        .select({ n: count() })
        .from(issueStars)
        .where(and(eq(issueStars.userId, userId), eq(issueStars.workspaceId, workspaceId)));
      const [already] = await db
        .select({ issueId: issueStars.issueId })
        .from(issueStars)
        .where(and(eq(issueStars.userId, userId), eq(issueStars.issueId, issue.id)));
      if (!already && (kept?.n ?? 0) >= STARS_MAX) {
        throw new ApiError(
          409,
          'too_many_stars',
          `You can star up to ${STARS_MAX} issues here. Unstar one to make room.`,
        );
      }
      await db
        .insert(issueStars)
        .values({ userId, issueId: issue.id, workspaceId })
        .onConflictDoNothing();
      return undefined;
    },
  );

  /** Whether this person watches the issue now. */
  async function watching(userId: string, issueId: string) {
    const [row] = await db
      .select({ issueId: issueWatchers.issueId })
      .from(issueWatchers)
      .where(and(eq(issueWatchers.userId, userId), eq(issueWatchers.issueId, issueId)));
    return { watching: !!row };
  }

  serve(
    app,
    contracts['issues.watching'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { issueId } }) => {
      const { workspaceId } = currentMembership(request);
      const issue = await issueIn(db, workspaceId, issueId, currentUser(request).id);
      return watching(currentUser(request).id, issue.id);
    },
  );

  serve(
    app,
    contracts['issues.watch'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read'), markLimit] },
    async (request, { params: { issueId } }) => {
      const { workspaceId } = currentMembership(request);
      const userId = currentUser(request).id;
      const issue = await issueIn(db, workspaceId, issueId, currentUser(request).id);
      await db
        .insert(issueWatchers)
        .values({ userId, issueId: issue.id, workspaceId })
        .onConflictDoNothing();
      return watching(userId, issue.id);
    },
  );

  serve(
    app,
    contracts['issues.unwatch'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read'), markLimit] },
    async (request, { params: { issueId } }) => {
      const { workspaceId } = currentMembership(request);
      const userId = currentUser(request).id;
      const issue = await issueIn(db, workspaceId, issueId, currentUser(request).id);
      await db
        .delete(issueWatchers)
        .where(and(eq(issueWatchers.userId, userId), eq(issueWatchers.issueId, issue.id)));
      return watching(userId, issue.id);
    },
  );

  serve(
    app,
    contracts['stars.remove'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read'), markLimit] },
    async (request, { params: { issueId } }) => {
      const { workspaceId } = currentMembership(request);
      const issue = await issueIn(db, workspaceId, issueId, currentUser(request).id);
      await db
        .delete(issueStars)
        .where(
          and(eq(issueStars.userId, currentUser(request).id), eq(issueStars.issueId, issue.id)),
        );
      return undefined;
    },
  );
}
