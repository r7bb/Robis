import {
  boardVisibleTo,
  customers,
  cycles,
  type Database,
  holdLock,
  labels,
  memberNow,
  milestones,
  pgErrorCode,
  recordAudit,
  releases,
  savedViews,
  workspaceMembers,
} from '@robis/database';
import {
  type BoardFilter,
  type BoardLayout,
  boardFilterSchema,
  boardLayoutSchema,
  contracts,
  isUuid,
  NO_ASSIGNEE,
  NO_CYCLE,
  NO_LABEL,
  NO_MILESTONE,
  NO_RELEASE,
  plainLayout,
  SAVED_VIEWS_PER_PROJECT,
} from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve, shape } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { withIdempotency } from '../plugins/idempotency.ts';
import { loadProject } from './projects.ts';

/**
 * Saved views (C1): named board filters. Anyone who can read a project's
 * issues sees its views; members (who shape projects) make, rename and
 * delete them.
 * Each change is audited and goes through the idempotency ledger.
 */

const UNIQUE_VIOLATION = '23505';

const columns = {
  id: savedViews.id,
  projectId: savedViews.projectId,
  name: savedViews.name,
  filter: savedViews.filter,
  layout: savedViews.layout,
  createdBy: savedViews.createdBy,
  createdAt: savedViews.createdAt,
};

type Row = { filter: string; layout: string | null } & Record<string, unknown>;

/**
 * A stored filter read back. One that no longer parses (from a later schema,
 * say) shows as "everything" rather than failing the whole list.
 */
export function readFilter(raw: string): BoardFilter {
  try {
    const parsed = boardFilterSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

/** Every field a board filter has, in the schema's order. */
const FILTER_FIELDS = Object.keys(boardFilterSchema.shape) as (keyof BoardFilter)[];

/**
 * A filter as one string, every field in a fixed order (those not set left
 * out), so two can be compared and the whole filter is kept.
 */
const canonical = (filter: BoardFilter) =>
  JSON.stringify(Object.fromEntries(FILTER_FIELDS.map((field) => [field, filter[field]])));

/** A stored layout read back; none, or one that no longer parses, is the plain board. */
export function readLayout(raw: string | null): BoardLayout {
  if (!raw) return {};
  try {
    const parsed = boardLayoutSchema.safeParse(JSON.parse(raw));
    return parsed.success ? plainLayout(parsed.data) : {};
  } catch {
    return {};
  }
}

/** A view's filter and layout as one string, so two views can be compared. */
const canonicalView = (filter: BoardFilter, layout: BoardLayout) =>
  `${canonical(filter)}|${JSON.stringify(plainLayout(layout))}`;

const present = <T extends Row>(row: T) => ({
  ...row,
  filter: readFilter(row.filter),
  layout: readLayout(row.layout),
});

/**
 * A filter may only name this workspace's labels, people and customers, so
 * a saved view cannot be used to probe ids from elsewhere.
 */
async function assertFilterInWorkspace(db: Database, workspaceId: string, filter: BoardFilter) {
  // `none` names no label, so there is none to check.
  if (filter.labelId && filter.labelId !== NO_LABEL) {
    const [label] = await db
      .select({ id: labels.id })
      .from(labels)
      .where(and(eq(labels.id, filter.labelId), eq(labels.workspaceId, workspaceId)));
    if (!label)
      throw ApiError.badRequest('That label is not one of this workspace’s', 'bad_filter');
  }
  // `none` names nobody, so there is no one to check.
  if (filter.assigneeId && filter.assigneeId !== NO_ASSIGNEE) {
    const [member] = await db
      .select({ id: workspaceMembers.userId })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspaceId),
          eq(workspaceMembers.userId, filter.assigneeId),
          memberNow(),
        ),
      );
    if (!member) throw ApiError.badRequest('That person is not in this workspace', 'bad_filter');
  }
  if (filter.customerId) {
    const [customer] = await db
      .select({ id: customers.id })
      .from(customers)
      .where(and(eq(customers.id, filter.customerId), eq(customers.workspaceId, workspaceId)));
    if (!customer) {
      throw ApiError.badRequest('That customer is not one of this workspace’s', 'bad_filter');
    }
  }
}

/**
 * A cycle or milestone the filter names must be this board's, and a release
 * this workspace's.
 */
async function assertPlansInWorkspace(
  db: Database,
  workspaceId: string,
  projectId: string,
  filter: BoardFilter,
) {
  if (filter.cycleId && filter.cycleId !== NO_CYCLE) {
    const [cycle] = await db
      .select({ id: cycles.id })
      .from(cycles)
      .where(
        and(
          eq(cycles.id, filter.cycleId),
          eq(cycles.workspaceId, workspaceId),
          eq(cycles.projectId, projectId),
        ),
      );
    if (!cycle) throw ApiError.badRequest('That cycle is not one of this board’s', 'bad_filter');
  }
  if (filter.milestoneId && filter.milestoneId !== NO_MILESTONE) {
    const [milestone] = await db
      .select({ id: milestones.id })
      .from(milestones)
      .where(
        and(
          eq(milestones.id, filter.milestoneId),
          eq(milestones.workspaceId, workspaceId),
          eq(milestones.projectId, projectId),
        ),
      );
    if (!milestone) {
      throw ApiError.badRequest('That milestone is not one of this board’s', 'bad_filter');
    }
  }
  if (filter.releaseId && filter.releaseId !== NO_RELEASE) {
    const [release] = await db
      .select({ id: releases.id })
      .from(releases)
      .where(and(eq(releases.id, filter.releaseId), eq(releases.workspaceId, workspaceId)));
    if (!release)
      throw ApiError.badRequest('That release is not one of this workspace’s', 'bad_filter');
  }
}

export async function savedViewRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['savedViews.list'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { projectId } }) => {
      const { workspaceId } = currentMembership(request);
      await loadProject(db, workspaceId, projectId, currentUser(request).id);
      const rows = await db
        .select(columns)
        .from(savedViews)
        .where(and(eq(savedViews.projectId, projectId), eq(savedViews.workspaceId, workspaceId)))
        .orderBy(asc(savedViews.name));
      return { views: rows.map(present) };
    },
  );

  serve(
    app,
    contracts['savedViews.create'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { projectId }, body }, reply) => {
      const { workspaceId } = currentMembership(request);
      await loadProject(db, workspaceId, projectId, currentUser(request).id);
      await assertFilterInWorkspace(db, workspaceId, body.filter);
      await assertPlansInWorkspace(db, workspaceId, projectId, body.filter);
      const actor = auditActor(request);

      return withIdempotency(db, request, reply, 201, async () => {
        try {
          const view = await db.transaction(async (tx) => {
            // One create at a time per project, so two at once cannot both
            // pass the checks below and go over the cap or keep one filter twice.
            await holdLock(tx, `saved-views:${projectId}`);
            const kept = await tx
              .select({
                name: savedViews.name,
                filter: savedViews.filter,
                layout: savedViews.layout,
              })
              .from(savedViews)
              .where(eq(savedViews.projectId, projectId));
            if (kept.length >= SAVED_VIEWS_PER_PROJECT) {
              throw ApiError.conflict(
                `A project keeps up to ${SAVED_VIEWS_PER_PROJECT} views; delete one first`,
                'too_many_views',
              );
            }
            const layout = plainLayout(body.layout);
            const wanted = canonicalView(body.filter, layout);
            const twin = kept.find(
              (view) => canonicalView(readFilter(view.filter), readLayout(view.layout)) === wanted,
            );
            if (twin) {
              throw ApiError.conflict(
                `“${twin.name}” shows these issues this way already`,
                'view_exists',
              );
            }
            const [row] = await tx
              .insert(savedViews)
              .values({
                workspaceId,
                projectId,
                name: body.name,
                filter: canonical(body.filter),
                layout: Object.keys(layout).length > 0 ? JSON.stringify(layout) : null,
                createdBy: currentUser(request).id,
              })
              .returning(columns);
            await recordAudit(tx, actor, {
              workspaceId,
              entityType: 'saved_view',
              entityId: row!.id,
              eventType: 'saved_view.created',
              payload: { name: row!.name, projectId, filter: body.filter, layout },
            });
            return present(row!);
          });
          return shape(contracts['savedViews.create'], { view });
        } catch (error) {
          if (pgErrorCode(error) === UNIQUE_VIOLATION) {
            throw ApiError.conflict('A view with that name exists already', 'view_exists');
          }
          throw error;
        }
      });
    },
  );

  serve(
    app,
    contracts['savedViews.update'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { viewId }, body }, reply) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(viewId)) throw ApiError.notFound('View not found');
      const actor = auditActor(request);
      return withIdempotency(db, request, reply, 200, async () => {
        try {
          const view = await db.transaction(async (tx) => {
            const [before] = await tx
              .select(columns)
              .from(savedViews)
              .where(
                and(
                  eq(savedViews.id, viewId),
                  eq(savedViews.workspaceId, workspaceId),
                  // A view of a private board they are not on is not there.
                  boardVisibleTo(currentUser(request).id, savedViews.projectId),
                ),
              )
              .for('update');
            if (!before) throw ApiError.notFound('View not found');
            // The name it has already: nothing changes, and nothing is written down.
            if (before.name === body.name) return present(before);
            const [row] = await tx
              .update(savedViews)
              .set({ name: body.name })
              .where(and(eq(savedViews.id, viewId), eq(savedViews.workspaceId, workspaceId)))
              .returning(columns);
            await recordAudit(tx, actor, {
              workspaceId,
              entityType: 'saved_view',
              entityId: viewId,
              eventType: 'saved_view.renamed',
              payload: { from: before.name, to: row!.name, projectId: row!.projectId },
            });
            return present(row!);
          });
          return shape(contracts['savedViews.update'], { view });
        } catch (error) {
          if (pgErrorCode(error) === UNIQUE_VIOLATION) {
            throw ApiError.conflict('A view with that name exists already', 'view_exists');
          }
          throw error;
        }
      });
    },
  );

  serve(
    app,
    contracts['savedViews.delete'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { viewId } }) => {
      const { workspaceId } = currentMembership(request);
      if (!isUuid(viewId)) throw ApiError.notFound('View not found');
      await db.transaction(async (tx) => {
        const [gone] = await tx
          .delete(savedViews)
          .where(
            and(
              eq(savedViews.id, viewId),
              eq(savedViews.workspaceId, workspaceId),
              boardVisibleTo(currentUser(request).id, savedViews.projectId),
            ),
          )
          .returning({ name: savedViews.name, projectId: savedViews.projectId });
        if (!gone) throw ApiError.notFound('View not found');
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'saved_view',
          entityId: viewId,
          eventType: 'saved_view.deleted',
          payload: { name: gone.name, projectId: gone.projectId },
        });
      });
      return undefined;
    },
  );
}
