import {
  boardVisibleTo,
  type Database,
  projectRowVisibleTo,
  projects,
  projectUpdateDrafts,
  projectUpdates,
  recordAudit,
  users,
} from '@robis/database';
import { can, contracts, isUuid, PROJECT_UPDATE_FRESH_DAYS } from '@robis/shared';
import { and, desc, eq, gte } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { FastifyInstance } from 'fastify';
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

/** The latest a board's list shows. */
const UPDATES_SHOWN = 20;
const UPDATES_PER_HOUR = 20;
const DAY_MS = 86_400_000;

const approver = alias(users, 'approver');
const drafter = alias(users, 'drafter');

const columns = {
  id: projectUpdates.id,
  projectId: projectUpdates.projectId,
  health: projectUpdates.health,
  body: projectUpdates.body,
  authorId: projectUpdates.authorId,
  authorName: users.name,
  approvedByName: approver.name,
  draftedByName: drafter.name,
  createdAt: projectUpdates.createdAt,
};

/**
 * Updates with their author and, for one posted from a weekly draft, who
 * approved it: the draft keeps the update it posted.
 */
const withPeople = (db: Database) =>
  db
    .select(columns)
    .from(projectUpdates)
    .innerJoin(users, eq(users.id, projectUpdates.authorId))
    .leftJoin(projectUpdateDrafts, eq(projectUpdateDrafts.updateId, projectUpdates.id))
    .leftJoin(approver, eq(approver.id, projectUpdateDrafts.decidedBy))
    .leftJoin(drafter, eq(drafter.id, projectUpdates.delegateId));

/**
 * Project updates: written by members, read by everyone who may read the
 * board, taken down by their author or an admin. Each is in the audit log
 * by length, not by what it says.
 */
export async function projectUpdateRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const writeLimit = rateLimit({
    name: 'project-updates',
    limit: UPDATES_PER_HOUR,
    windowMs: 3_600_000,
  });

  serve(
    app,
    contracts['projectUpdates.list'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request, { params: { projectId } }) => {
      const project = await loadProject(
        db,
        currentMembership(request).workspaceId,
        projectId,
        currentUser(request).id,
      );
      const updates = await withPeople(db)
        .where(eq(projectUpdates.projectId, project.id))
        .orderBy(desc(projectUpdates.createdAt))
        .limit(UPDATES_SHOWN);
      return { updates };
    },
  );

  serve(
    app,
    contracts['projectUpdates.latest'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      const since = new Date(Date.now() - PROJECT_UPDATE_FRESH_DAYS * DAY_MS);
      const updates = await db
        .selectDistinctOn([projectUpdates.projectId], columns)
        .from(projectUpdates)
        .innerJoin(users, eq(users.id, projectUpdates.authorId))
        .leftJoin(projectUpdateDrafts, eq(projectUpdateDrafts.updateId, projectUpdates.id))
        .leftJoin(approver, eq(approver.id, projectUpdateDrafts.decidedBy))
        .leftJoin(drafter, eq(drafter.id, projectUpdates.delegateId))
        .innerJoin(projects, eq(projects.id, projectUpdates.projectId))
        .where(
          and(
            eq(projectUpdates.workspaceId, workspaceId),
            eq(projects.archived, false),
            gte(projectUpdates.createdAt, since),
            // Only boards the asker may read (board-access.ts).
            projectRowVisibleTo(currentUser(request).id),
          ),
        )
        .orderBy(projectUpdates.projectId, desc(projectUpdates.createdAt));
      return { updates };
    },
  );

  serve(
    app,
    contracts['projectUpdates.create'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update'), writeLimit] },
    async (request, { params: { projectId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      const me = currentUser(request);
      const made = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(projectUpdates)
          .values({ workspaceId, projectId: project.id, authorId: me.id, ...body })
          .returning();
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'project',
          entityId: project.id,
          eventType: 'project.update_posted',
          payload: { health: body.health, length: body.body.length },
        });
        return row!;
      });
      return {
        update: { ...made, authorName: me.name, approvedByName: null, draftedByName: null },
      };
    },
  );

  serve(
    app,
    contracts['projectUpdates.remove'],
    { preHandler: [requireAuth, requireMembership(db, 'project:read')] },
    async (request, { params: { updateId } }) => {
      const { workspaceId, role } = currentMembership(request);
      if (!isUuid(updateId)) throw ApiError.notFound('Update not found');
      const [row] = await db
        .select({
          id: projectUpdates.id,
          authorId: projectUpdates.authorId,
          projectId: projectUpdates.projectId,
        })
        .from(projectUpdates)
        .where(
          and(
            eq(projectUpdates.id, updateId),
            eq(projectUpdates.workspaceId, workspaceId),
            // An update on a private board the asker is not on is not there.
            boardVisibleTo(currentUser(request).id, projectUpdates.projectId),
          ),
        );
      if (!row) throw ApiError.notFound('Update not found');
      if (row.authorId !== currentUser(request).id && !can(role, 'project:delete')) {
        throw ApiError.forbidden('Only its author, or an admin, takes an update down');
      }
      await db.transaction(async (tx) => {
        await tx.delete(projectUpdates).where(eq(projectUpdates.id, row.id));
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'project',
          entityId: row.projectId,
          eventType: 'project.update_removed',
          payload: { updateId: row.id },
        });
      });
      return undefined;
    },
  );
}
