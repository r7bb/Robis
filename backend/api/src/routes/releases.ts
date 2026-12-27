import {
  boardVisibleTo,
  type Database,
  type Executor,
  issues,
  projectRowVisibleTo,
  projects,
  recordAudit,
  releases,
} from '@robis/database';
import { can, canonicalZone, contracts, isUuid, releaseNotes } from '@robis/shared';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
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

// Which releases an issue may move between is checked where every issue
// edit goes: `assertReleaseMove` in issue-writes.ts.

const COUNTS = {
  id: releases.id,
  name: releases.name,
  targetOn: releases.targetOn,
  shippedAt: releases.shippedAt,
  notes: releases.notes,
  createdBy: releases.createdBy,
  total: sql<number>`count(${issues.id})::int`,
  done: sql<number>`(count(${issues.id}) filter (where ${issues.status} = 'DONE'))::int`,
  canceled: sql<number>`(count(${issues.id}) filter (where ${issues.status} = 'CANCELED'))::int`,
};

/**
 * Where a release's audit events sit: releases belong to the workspace, not
 * to a board, so each is its own entity. Payloads carry the name and day
 * only; the notes are rebuilt from the issues, whose own events say more.
 */
const about = (workspaceId: string, releaseId: string) => ({
  workspaceId,
  entityType: 'release',
  entityId: releaseId,
});

/** Releases: planned, given issues from any board, shipped with notes. */
export async function releaseRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  /**
   * Releases with their counts as `viewerId` may see them: an issue on a
   * private board they are not on is not counted (board-access.ts).
   */
  async function withCounts(workspaceId: string, viewerId: string, releaseId?: string) {
    return db
      .select(COUNTS)
      .from(releases)
      .leftJoin(
        issues,
        and(eq(issues.releaseId, releases.id), boardVisibleTo(viewerId, issues.projectId)),
      )
      .where(
        and(
          eq(releases.workspaceId, workspaceId),
          releaseId ? eq(releases.id, releaseId) : undefined,
        ),
      )
      .groupBy(releases.id)
      .orderBy(
        // Still to ship first, by the day aimed at (none last); then shipped, latest first.
        sql`${releases.shippedAt} is not null`,
        asc(releases.targetOn),
        desc(releases.shippedAt),
        asc(releases.createdAt),
      );
  }

  async function releaseIn(request: FastifyRequest, releaseId: string) {
    const { workspaceId } = currentMembership(request);
    if (!isUuid(releaseId)) throw ApiError.notFound('Release not found');
    const [row] = await withCounts(workspaceId, currentUser(request).id, releaseId);
    if (!row) throw ApiError.notFound('Release not found');
    return row;
  }

  /**
   * A release's issues: those `viewer` may read, or with `'notes'` those on
   * public boards only, as the notes are read by the whole workspace and may
   * be published; a private board's work never goes into them.
   */
  async function issuesOf(
    on: Executor,
    workspaceId: string,
    releaseId: string,
    viewer: string | 'notes',
  ) {
    const rows = await on
      .select({
        id: issues.id,
        number: issues.number,
        title: issues.title,
        status: issues.status,
        projectId: projects.id,
        projectName: projects.name,
        projectKey: projects.key,
      })
      .from(issues)
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .where(
        and(
          eq(issues.workspaceId, workspaceId),
          eq(issues.releaseId, releaseId),
          viewer === 'notes' ? eq(projects.private, false) : projectRowVisibleTo(viewer),
        ),
      )
      .orderBy(asc(projects.name), asc(issues.number));
    return rows.map(({ number, projectKey, ...row }) => ({
      ...row,
      key: `${projectKey}-${number}`,
    }));
  }

  serve(
    app,
    contracts['releases.list'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request) => ({
      releases: await withCounts(currentMembership(request).workspaceId, currentUser(request).id),
    }),
  );

  serve(
    app,
    contracts['releases.create'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { body }) => {
      const { workspaceId } = currentMembership(request);
      const made = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(releases)
          .values({
            workspaceId,
            name: body.name,
            targetOn: body.targetOn ?? null,
            timeZone: canonicalZone(body.timeZone ?? 'UTC') ?? 'UTC',
            createdBy: currentUser(request).id,
          })
          .returning({ id: releases.id });
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId, row!.id),
          eventType: 'release.created',
          payload: { name: body.name, targetOn: body.targetOn ?? null },
        });
        return row;
      });
      const [release] = await withCounts(workspaceId, currentUser(request).id, made!.id);
      return { release: release! };
    },
  );

  serve(
    app,
    contracts['releases.get'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { releaseId } }) => {
      const release = await releaseIn(request, releaseId);
      return {
        release,
        issues: await issuesOf(
          db,
          currentMembership(request).workspaceId,
          release.id,
          currentUser(request).id,
        ),
      };
    },
  );

  serve(
    app,
    contracts['releases.update'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { params: { releaseId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const release = await releaseIn(request, releaseId);
      const changes = {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.targetOn !== undefined ? { targetOn: body.targetOn } : {}),
      };
      const changed = await db.transaction(async (tx) => {
        // Only while still to ship: what shipped keeps the name and day its notes give.
        const [row] = await tx
          .update(releases)
          .set(changes)
          .where(and(eq(releases.id, release.id), sql`${releases.shippedAt} is null`))
          .returning({ id: releases.id });
        if (!row) return false;
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId, release.id),
          eventType: 'release.updated',
          payload: changes,
        });
        return true;
      });
      if (!changed) {
        throw ApiError.badRequest(
          'That release has shipped; it keeps its name and day',
          'release_shipped',
        );
      }
      const [after] = await withCounts(workspaceId, currentUser(request).id, release.id);
      return { release: after! };
    },
  );

  serve(
    app,
    contracts['releases.ship'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { params: { releaseId } }) => {
      const { workspaceId } = currentMembership(request);
      const release = await releaseIn(request, releaseId);
      if (release.shippedAt) {
        throw ApiError.badRequest('That release has already shipped', 'release_shipped');
      }
      await db.transaction(async (tx) => {
        // Held first: an issue moving in or out waits, so the notes are what
        // was in it; and two ships at once ship it once.
        const [held] = await tx
          .select({ name: releases.name, shippedAt: releases.shippedAt })
          .from(releases)
          .where(eq(releases.id, release.id))
          .for('update');
        if (!held || held.shippedAt) {
          throw ApiError.badRequest('That release has already shipped', 'release_shipped');
        }
        const now = new Date();
        const notes = releaseNotes({
          // As held now: a rename just before shipping is the name the notes give.
          name: held.name,
          shippedOn: now.toISOString().slice(0, 10),
          issues: await issuesOf(tx, workspaceId, release.id, 'notes'),
        });
        await tx.update(releases).set({ shippedAt: now, notes }).where(eq(releases.id, release.id));
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId, release.id),
          eventType: 'release.shipped',
          payload: { name: held.name, shippedOn: now.toISOString().slice(0, 10) },
        });
      });
      const [after] = await withCounts(workspaceId, currentUser(request).id, release.id);
      return { release: after! };
    },
  );

  serve(
    app,
    contracts['releases.remove'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { params: { releaseId } }) => {
      const { workspaceId, role } = currentMembership(request);
      const release = await releaseIn(request, releaseId);
      if (release.createdBy !== currentUser(request).id && !can(role, 'project:delete')) {
        throw ApiError.forbidden();
      }
      await db.transaction(async (tx) => {
        // Its issues stay where they are, in no release (the reference clears).
        const gone = await tx
          .delete(releases)
          .where(eq(releases.id, release.id))
          .returning({ id: releases.id });
        // Removed by someone else a moment ago: theirs is the event.
        if (gone.length === 0) return;
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId, release.id),
          eventType: 'release.removed',
          payload: { name: release.name },
        });
      });
      return undefined;
    },
  );
}
