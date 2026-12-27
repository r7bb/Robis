import {
  boardStates,
  type Database,
  type Executor,
  holdLock,
  issues,
  pgErrorCode,
  publishEvent,
  recordAudit,
  type Tx,
} from '@robis/database';
import {
  BOARD_STATES_MAX,
  contracts,
  ISSUE_STATUSES,
  type IssueStatus,
  isUuid,
} from '@robis/shared';
import { and, asc, count, eq, max, sql } from 'drizzle-orm';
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

/**
 * A board's own statuses (board-states.ts in the contracts): read by anyone
 * who may read the board; made, renamed, recoloured, ordered and deleted by
 * whoever may set the board's rules. Deleting one leaves its issues in its
 * category, in the category's own status (the reference clears).
 */

const UNIQUE_VIOLATION = '23505';

/** How many changes to a board's statuses one person makes in a minute. */
const CHANGES_PER_MINUTE = 60;

/** Changes to one board's statuses, one at a time: the count, the order. */
const lockKey = (projectId: string) => `board-states:${projectId}`;

/** A status as the API answers with it, with how many of the board's issues are in it. */
const STATE_ROW = {
  id: boardStates.id,
  projectId: boardStates.projectId,
  category: boardStates.category,
  name: boardStates.name,
  colour: boardStates.colour,
  position: boardStates.position,
  createdAt: boardStates.createdAt,
  issues: sql<number>`(select count(*) from ${issues} i where i.state_id = ${boardStates}.id and i.status = ${boardStates}.category)::int`,
};

/** A board's own statuses, by category and then their order, or only the one named. */
async function statesOf(db: Executor, workspaceId: string, projectId: string, onlyId?: string) {
  const rows = await db
    .select(STATE_ROW)
    .from(boardStates)
    .where(
      and(
        eq(boardStates.workspaceId, workspaceId),
        eq(boardStates.projectId, projectId),
        onlyId ? eq(boardStates.id, onlyId) : undefined,
      ),
    )
    .orderBy(asc(boardStates.position), asc(boardStates.createdAt));
  // In the order of the five, each category's in its own order.
  return ISSUE_STATUSES.flatMap((category) => rows.filter((row) => row.category === category));
}

async function oneState(db: Executor, workspaceId: string, projectId: string, id: string) {
  const [state] = await statesOf(db, workspaceId, projectId, id);
  // Deleted by someone else in the moment between.
  if (!state) throw ApiError.notFound('Status not found');
  return state;
}

/** A name another of the board's statuses has, in any case, as the conflict the client shows. */
function nameTaken(error: unknown): never {
  if (pgErrorCode(error) === UNIQUE_VIOLATION) {
    throw ApiError.conflict('This board has a status with that name already', 'state_exists');
  }
  throw error;
}

/**
 * One of the board's own statuses, for an issue on that board to move
 * into, held until the change commits so it is not deleted meanwhile.
 * Another board's, or another workspace's, is refused as one not here.
 */
export async function heldState(
  tx: Tx,
  workspaceId: string,
  projectId: string,
  stateId: string,
): Promise<{ id: string; category: IssueStatus; name: string }> {
  const [state] = await tx
    .select({ id: boardStates.id, category: boardStates.category, name: boardStates.name })
    .from(boardStates)
    .where(
      and(
        eq(boardStates.id, stateId),
        eq(boardStates.workspaceId, workspaceId),
        eq(boardStates.projectId, projectId),
      ),
    )
    .for('share');
  if (!state) throw ApiError.badRequest('That status is not one of this board’s', 'bad_state');
  return state;
}

/** A status's name, or null for none or one gone: what an issue's history says it left. */
export async function stateNameOf(db: Executor, workspaceId: string, stateId: string | null) {
  if (!stateId) return null;
  const [state] = await db
    .select({ name: boardStates.name })
    .from(boardStates)
    .where(and(eq(boardStates.id, stateId), eq(boardStates.workspaceId, workspaceId)));
  return state?.name ?? null;
}

const about = (workspaceId: string, projectId: string) => ({
  workspaceId,
  entityType: 'project',
  entityId: projectId,
});

/** Everyone looking at the workspace hears it: the board on show reads its columns again. */
function tellBoard(db: Database, request: FastifyRequest, projectId: string) {
  return publishEvent(db, {
    type: 'board_states.changed',
    workspaceId: currentMembership(request).workspaceId,
    projectId,
    actorId: currentUser(request).id,
  });
}

export async function boardStateRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const manage = {
    preHandler: [
      requireAuth,
      requireMembership(db, 'project:update'),
      rateLimit({ name: 'board-states', limit: CHANGES_PER_MINUTE, windowMs: 60_000 }),
    ],
  };

  async function stateIn(request: FastifyRequest, stateId: string) {
    const { workspaceId } = currentMembership(request);
    if (!isUuid(stateId)) throw ApiError.notFound('Status not found');
    const [row] = await db
      .select()
      .from(boardStates)
      .where(and(eq(boardStates.id, stateId), eq(boardStates.workspaceId, workspaceId)));
    if (!row) throw ApiError.notFound('Status not found');
    return row;
  }

  serve(
    app,
    contracts['boardStates.list'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { projectId } }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      return { states: await statesOf(db, workspaceId, project.id) };
    },
  );

  serve(app, contracts['boardStates.create'], manage, async (request, { params, body }) => {
    const { workspaceId } = currentMembership(request);
    const project = await loadProject(db, workspaceId, params.projectId, currentUser(request).id);
    const id = await db
      .transaction(async (tx) => {
        // One at a time per board, so two added at once cannot both pass
        // the count, nor take the same place at the end.
        await holdLock(tx, lockKey(project.id));
        const [{ n } = { n: 0 }] = await tx
          .select({ n: count() })
          .from(boardStates)
          .where(eq(boardStates.projectId, project.id));
        if (n >= BOARD_STATES_MAX) {
          throw ApiError.conflict(
            `A board keeps at most ${BOARD_STATES_MAX} statuses of its own`,
            'too_many',
          );
        }
        const [{ last } = { last: null }] = await tx
          .select({ last: max(boardStates.position) })
          .from(boardStates)
          .where(
            and(eq(boardStates.projectId, project.id), eq(boardStates.category, body.category)),
          );
        const [made] = await tx
          .insert(boardStates)
          .values({
            workspaceId,
            projectId: project.id,
            category: body.category,
            name: body.name,
            colour: body.colour,
            position: last === null ? 0 : last + 1,
          })
          .returning({ id: boardStates.id });
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId, project.id),
          eventType: 'board_state.created',
          payload: { stateId: made!.id, name: body.name, category: body.category },
        });
        return made!.id;
      })
      .catch(nameTaken);
    await tellBoard(db, request, project.id);
    return { state: await oneState(db, workspaceId, project.id, id) };
  });

  serve(app, contracts['boardStates.update'], manage, async (request, { params, body }) => {
    const { workspaceId } = currentMembership(request);
    const before = await stateIn(request, params.stateId);
    await db
      .transaction(async (tx) => {
        const [changed] = await tx
          .update(boardStates)
          .set(body)
          .where(and(eq(boardStates.id, before.id), eq(boardStates.workspaceId, workspaceId)))
          .returning({ id: boardStates.id });
        // Deleted by someone else in the moment between: nothing to record.
        if (!changed) throw ApiError.notFound('Status not found');
        const name = body.name ?? before.name;
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId, before.projectId),
          eventType: 'board_state.updated',
          payload: {
            stateId: before.id,
            name,
            ...(name !== before.name ? { from: before.name } : {}),
            fields: Object.keys(body).sort(),
          },
        });
      })
      .catch(nameTaken);
    await tellBoard(db, request, before.projectId);
    return { state: await oneState(db, workspaceId, before.projectId, before.id) };
  });

  serve(app, contracts['boardStates.reorder'], manage, async (request, { params, body }) => {
    const { workspaceId } = currentMembership(request);
    const project = await loadProject(db, workspaceId, params.projectId, currentUser(request).id);
    const wanted = body.stateIds.map((id) => id.toLowerCase());
    await db.transaction(async (tx) => {
      await holdLock(tx, lockKey(project.id));
      const kept = await tx
        .select({ id: boardStates.id, position: boardStates.position })
        .from(boardStates)
        .where(
          and(
            eq(boardStates.workspaceId, workspaceId),
            eq(boardStates.projectId, project.id),
            eq(boardStates.category, body.category),
          ),
        );
      const known = new Set(kept.map((row) => row.id));
      // Every one of the category's, each once and nothing else: a list made
      // before someone added or deleted one is refused, not half applied.
      if (wanted.length !== known.size || wanted.some((id) => !known.has(id))) {
        throw ApiError.conflict('The statuses changed meanwhile: order them again', 'stale_order');
      }
      const placeOf = new Map(kept.map((row) => [row.id, row.position]));
      const moved = wanted.filter((id, place) => placeOf.get(id) !== place);
      if (moved.length === 0) return;
      for (const id of moved) {
        await tx
          .update(boardStates)
          .set({ position: wanted.indexOf(id) })
          .where(and(eq(boardStates.id, id), eq(boardStates.workspaceId, workspaceId)));
      }
      await recordAudit(tx, auditActor(request), {
        ...about(workspaceId, project.id),
        eventType: 'board_state.reordered',
        payload: { name: project.name, category: body.category },
      });
    });
    await tellBoard(db, request, project.id);
    return { states: await statesOf(db, workspaceId, project.id) };
  });

  serve(app, contracts['boardStates.remove'], manage, async (request, { params }) => {
    const { workspaceId } = currentMembership(request);
    const row = await stateIn(request, params.stateId);
    await db.transaction(async (tx) => {
      // Taken in the same order as adding and reordering.
      await holdLock(tx, lockKey(row.projectId));
      // Its issues stay in its category, in the category's own status: said
      // here, so each is seen as changed, rather than left to the reference.
      const moved = await tx
        .update(issues)
        .set({ stateId: null, updatedAt: new Date() })
        .where(and(eq(issues.workspaceId, workspaceId), eq(issues.stateId, row.id)))
        .returning({ id: issues.id });
      const [gone] = await tx
        .delete(boardStates)
        .where(and(eq(boardStates.id, row.id), eq(boardStates.workspaceId, workspaceId)))
        .returning({ id: boardStates.id });
      if (!gone) throw ApiError.notFound('Status not found');
      await recordAudit(tx, auditActor(request), {
        ...about(workspaceId, row.projectId),
        eventType: 'board_state.deleted',
        payload: {
          stateId: row.id,
          name: row.name,
          category: row.category,
          issues: moved.length,
        },
      });
    });
    await tellBoard(db, request, row.projectId);
    return undefined;
  });
}
