import {
  boardVisibleTo,
  type Database,
  type Executor,
  hillPositions,
  holdLock,
  issues,
  milestones,
  publishEvent,
  recordAudit,
} from '@robis/database';
import { can, contracts, doneShare, isUuid, MILESTONES_PER_BOARD } from '@robis/shared';
import { and, asc, count, eq, isNull, max, sql } from 'drizzle-orm';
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
import { loadProject } from './projects.ts';

/** Changes to one board's milestones, one at a time: the count, the order. */
const lockKey = (projectId: string) => `milestones:${projectId}`;

/**
 * A milestone and how its issues stand, to select with the issues
 * left-joined on `issues.milestone_id` and grouped by the milestone. The
 * cancelled are left out of the total, as a cycle counts them.
 */
const MILESTONE_COUNTS = {
  id: milestones.id,
  projectId: milestones.projectId,
  name: milestones.name,
  targetOn: milestones.targetOn,
  position: milestones.position,
  createdAt: milestones.createdAt,
  updatedAt: milestones.updatedAt,
  total: sql<number>`(count(${issues.id}) filter (where ${issues.status} <> 'CANCELED'))::int`,
  done: sql<number>`(count(${issues.id}) filter (where ${issues.status} = 'DONE'))::int`,
};

type Counted = { total: number; done: number };

/** The counts as the answer has them: with what is still open and the share done. */
const withProgress = <T extends Counted>(row: T) => ({
  ...row,
  open: row.total - row.done,
  doneShare: doneShare(row),
});

/** A board's milestones in its order, or only the one named, each with its progress. */
export async function milestonesOf(
  db: Executor,
  workspaceId: string,
  projectId: string,
  onlyId?: string,
) {
  const rows = await db
    .select(MILESTONE_COUNTS)
    .from(milestones)
    .leftJoin(
      issues,
      // Waiting in triage is not on the board yet, so it counts towards nothing.
      and(eq(issues.milestoneId, milestones.id), isNull(issues.triageEnteredAt)),
    )
    .where(
      and(
        eq(milestones.workspaceId, workspaceId),
        eq(milestones.projectId, projectId),
        onlyId ? eq(milestones.id, onlyId) : undefined,
      ),
    )
    .groupBy(milestones.id)
    .orderBy(asc(milestones.position), asc(milestones.createdAt), asc(milestones.id));
  return rows.map(withProgress);
}

async function oneMilestone(db: Executor, workspaceId: string, projectId: string, id: string) {
  const [milestone] = await milestonesOf(db, workspaceId, projectId, id);
  // Deleted by someone else in the moment between.
  if (!milestone) throw ApiError.notFound('Milestone not found');
  return milestone;
}

/**
 * A milestone on this board, or refused as one not here: another board's,
 * or another workspace's, is never told apart from one that does not exist.
 */
export async function assertMilestoneOn(
  db: Executor,
  workspaceId: string,
  projectId: string,
  milestoneId: string,
) {
  const [row] = await db
    .select({ id: milestones.id })
    .from(milestones)
    .where(
      and(
        eq(milestones.id, milestoneId),
        eq(milestones.workspaceId, workspaceId),
        eq(milestones.projectId, projectId),
      ),
    );
  if (!row) throw ApiError.badRequest('That milestone is not on this board', 'bad_milestone');
}

const about = (workspaceId: string, projectId: string) => ({
  workspaceId,
  entityType: 'project',
  entityId: projectId,
});

/** Everyone looking at the workspace hears it: the board on show reads its milestones again. */
function tellBoard(db: Database, request: FastifyRequest, projectId: string) {
  return publishEvent(db, {
    type: 'milestone.changed',
    workspaceId: currentMembership(request).workspaceId,
    projectId,
    actorId: currentUser(request).id,
  });
}

/**
 * Milestones: named points a board's work is heading for. Read by anyone
 * who may read the board; added, renamed, moved and ordered by anyone who
 * may edit its issues; deleted by whoever made one or may manage the
 * board, which leaves its issues on the board in no milestone.
 */
export async function milestoneRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  async function milestoneIn(request: FastifyRequest, milestoneId: string) {
    const { workspaceId } = currentMembership(request);
    if (!isUuid(milestoneId)) throw ApiError.notFound('Milestone not found');
    const [row] = await db
      .select()
      .from(milestones)
      .where(
        and(
          eq(milestones.id, milestoneId),
          eq(milestones.workspaceId, workspaceId),
          // One on a private board the asker is not on is not there (board-access.ts).
          boardVisibleTo(currentUser(request).id, milestones.projectId),
        ),
      );
    if (!row) throw ApiError.notFound('Milestone not found');
    return row;
  }

  serve(
    app,
    contracts['milestones.list'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { projectId } }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      return { milestones: await milestonesOf(db, workspaceId, project.id) };
    },
  );

  serve(
    app,
    contracts['milestones.create'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { params: { projectId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      const id = await db.transaction(async (tx) => {
        // One at a time per board, so two added at once cannot both pass
        // the count, nor take the same place at the end.
        await holdLock(tx, lockKey(project.id));
        const [{ n, last } = { n: 0, last: null }] = await tx
          .select({ n: count(), last: max(milestones.position) })
          .from(milestones)
          .where(eq(milestones.projectId, project.id));
        if (n >= MILESTONES_PER_BOARD) {
          throw ApiError.conflict(
            `A board keeps at most ${MILESTONES_PER_BOARD} milestones`,
            'too_many',
          );
        }
        const [made] = await tx
          .insert(milestones)
          .values({
            workspaceId,
            projectId: project.id,
            name: body.name,
            targetOn: body.targetOn ?? null,
            position: last === null ? 0 : last + 1,
            createdBy: currentUser(request).id,
          })
          .returning({ id: milestones.id });
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId, project.id),
          eventType: 'milestone.created',
          payload: { milestoneId: made!.id, name: body.name },
        });
        return made!.id;
      });
      await tellBoard(db, request, project.id);
      return { milestone: await oneMilestone(db, workspaceId, project.id, id) };
    },
  );

  serve(
    app,
    contracts['milestones.update'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { params: { milestoneId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const before = await milestoneIn(request, milestoneId);
      await db.transaction(async (tx) => {
        const [changed] = await tx
          .update(milestones)
          .set({ ...body, updatedAt: new Date() })
          .where(and(eq(milestones.id, before.id), eq(milestones.workspaceId, workspaceId)))
          .returning({ id: milestones.id });
        // Deleted by someone else in the moment between: nothing to record.
        if (!changed) throw ApiError.notFound('Milestone not found');
        const name = body.name ?? before.name;
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId, before.projectId),
          eventType: 'milestone.updated',
          payload: {
            milestoneId: before.id,
            name,
            ...(name !== before.name ? { from: before.name } : {}),
            ...(body.targetOn !== undefined && body.targetOn !== before.targetOn
              ? { targetOn: body.targetOn }
              : {}),
            fields: Object.keys(body).sort(),
          },
        });
      });
      await tellBoard(db, request, before.projectId);
      return { milestone: await oneMilestone(db, workspaceId, before.projectId, before.id) };
    },
  );

  serve(
    app,
    contracts['milestones.reorder'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { params: { projectId }, body: { milestoneIds } }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      const wanted = milestoneIds.map((id) => id.toLowerCase());
      await db.transaction(async (tx) => {
        await holdLock(tx, lockKey(project.id));
        const kept = await tx
          .select({ id: milestones.id, position: milestones.position })
          .from(milestones)
          .where(
            and(eq(milestones.workspaceId, workspaceId), eq(milestones.projectId, project.id)),
          );
        const known = new Set(kept.map((row) => row.id));
        // Every one of the board's, each once and nothing else: a list made
        // before someone added or deleted one is refused, not half applied.
        if (wanted.length !== known.size || wanted.some((id) => !known.has(id))) {
          throw ApiError.conflict(
            'The milestones changed meanwhile: order them again',
            'stale_order',
          );
        }
        const placeOf = new Map(kept.map((row) => [row.id, row.position]));
        const moved = wanted.filter((id, place) => placeOf.get(id) !== place);
        if (moved.length === 0) return;
        for (const id of moved) {
          await tx
            .update(milestones)
            .set({ position: wanted.indexOf(id), updatedAt: new Date() })
            .where(eq(milestones.id, id));
        }
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId, project.id),
          eventType: 'milestone.reordered',
          payload: { name: project.name },
        });
      });
      await tellBoard(db, request, project.id);
      return { milestones: await milestonesOf(db, workspaceId, project.id) };
    },
  );

  serve(
    app,
    contracts['milestones.remove'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:update')] },
    async (request, { params: { milestoneId } }) => {
      const { workspaceId, role } = currentMembership(request);
      const row = await milestoneIn(request, milestoneId);
      if (row.createdBy !== currentUser(request).id && !can(role, 'project:update')) {
        throw ApiError.forbidden();
      }
      await db.transaction(async (tx) => {
        // Taken in the same order as adding and reordering, so a reorder
        // never runs half against a milestone being deleted.
        await holdLock(tx, lockKey(row.projectId));
        // Its issues stay on the board, in no milestone (the reference clears).
        const [gone] = await tx
          .delete(milestones)
          .where(and(eq(milestones.id, row.id), eq(milestones.workspaceId, workspaceId)))
          .returning({ id: milestones.id });
        if (!gone) throw ApiError.notFound('Milestone not found');
        // Its dots on the board's hill go with it.
        await tx
          .delete(hillPositions)
          .where(
            and(
              eq(hillPositions.workspaceId, workspaceId),
              eq(hillPositions.subjectKind, 'milestone'),
              eq(hillPositions.subjectId, row.id),
            ),
          );
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId, row.projectId),
          eventType: 'milestone.deleted',
          payload: { milestoneId: row.id, name: row.name },
        });
      });
      await tellBoard(db, request, row.projectId);
      return undefined;
    },
  );
}
