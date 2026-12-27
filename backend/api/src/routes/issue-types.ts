import {
  type Database,
  type Executor,
  holdLock,
  issueTypes,
  pgErrorCode,
  projects,
  publishEvent,
  recordAudit,
  type Tx,
} from '@robis/database';
import {
  contracts,
  ISSUE_TYPES_KEPT_MAX,
  ISSUE_TYPES_MAX,
  isUuid,
  orderedTypeIds,
} from '@robis/shared';
import { and, count, eq, max } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import {
  assertTemplateHere,
  assertTypesHere,
  startTypes,
  typesLockKey,
  typesOf,
} from '../issues/types.ts';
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
 * The workspace's issue types (issue-types.ts in the contracts): read by
 * anyone who may read its issues; started, made, changed, ordered and
 * archived by whoever may set boards' rules, who also says which a board
 * uses. None is ever deleted, so an issue never loses its type.
 */

const UNIQUE_VIOLATION = '23505';

/** How many changes to the types one person makes in a minute. */
const CHANGES_PER_MINUTE = 60;

/** A name another type has, in any case, as the conflict the client shows. */
function nameTaken(error: unknown): never {
  if (pgErrorCode(error) === UNIQUE_VIOLATION) {
    throw ApiError.conflict('This workspace has a type with that name already', 'type_exists');
  }
  throw error;
}

async function oneType(db: Executor, workspaceId: string, id: string) {
  const [type] = await typesOf(db, workspaceId, id);
  if (!type) throw ApiError.notFound('Type not found');
  return type;
}

const about = (workspaceId: string) => ({
  workspaceId,
  entityType: 'workspace',
  entityId: workspaceId,
});

/**
 * Room for one more type in use: fewer than the most in use, and, for a new
 * one rather than one put back, fewer than the most kept.
 */
async function assertRoom(tx: Tx, workspaceId: string, isNew: boolean) {
  const [{ kept } = { kept: 0 }] = await tx
    .select({ kept: count() })
    .from(issueTypes)
    .where(eq(issueTypes.workspaceId, workspaceId));
  if (isNew && kept >= ISSUE_TYPES_KEPT_MAX) {
    throw ApiError.conflict(
      `A workspace keeps at most ${ISSUE_TYPES_KEPT_MAX} types`,
      'too_many_types',
    );
  }
  if ((await inUseCount(tx, workspaceId)) >= ISSUE_TYPES_MAX) {
    throw ApiError.conflict(
      `A workspace uses at most ${ISSUE_TYPES_MAX} types at once: archive one first`,
      'too_many_types',
    );
  }
}

async function inUseCount(db: Executor, workspaceId: string) {
  const [{ n } = { n: 0 }] = await db
    .select({ n: count() })
    .from(issueTypes)
    .where(and(eq(issueTypes.workspaceId, workspaceId), eq(issueTypes.archived, false)));
  return n;
}

export async function issueTypeRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const manage = {
    preHandler: [
      requireAuth,
      requireMembership(db, 'project:update'),
      rateLimit({ name: 'issue-types', limit: CHANGES_PER_MINUTE, windowMs: 60_000 }),
    ],
  };

  /** Everyone looking at the workspace hears it: pickers, cards and settings read the types again. */
  const tell = (request: FastifyRequest) =>
    publishEvent(db, {
      type: 'issue_types.changed',
      workspaceId: currentMembership(request).workspaceId,
      actorId: currentUser(request).id,
    });

  async function typeIn(request: FastifyRequest, typeId: string) {
    const { workspaceId } = currentMembership(request);
    if (!isUuid(typeId)) throw ApiError.notFound('Type not found');
    const [row] = await db
      .select()
      .from(issueTypes)
      .where(and(eq(issueTypes.id, typeId), eq(issueTypes.workspaceId, workspaceId)));
    if (!row) throw ApiError.notFound('Type not found');
    return row;
  }

  serve(
    app,
    contracts['issueTypes.list'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      return { types: await typesOf(db, workspaceId) };
    },
  );

  serve(app, contracts['issueTypes.start'], manage, async (request, { body }) => {
    const { workspaceId } = currentMembership(request);
    const started = await db.transaction(async (tx) => {
      const made = await startTypes(tx, workspaceId, body.locale);
      if (made) {
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId),
          eventType: 'issue_type.started',
          payload: {},
        });
      }
      return made;
    });
    if (started) await tell(request);
    return { types: await typesOf(db, workspaceId) };
  });

  serve(app, contracts['issueTypes.create'], manage, async (request, { body }) => {
    const { workspaceId } = currentMembership(request);
    if (body.templateId) await assertTemplateHere(db, workspaceId, body.templateId);
    const id = await db
      .transaction(async (tx) => {
        // The first type made: the starting three come first, so it joins them.
        if (await startTypes(tx, workspaceId, body.locale)) {
          await recordAudit(tx, auditActor(request), {
            ...about(workspaceId),
            eventType: 'issue_type.started',
            payload: {},
          });
        }
        await assertRoom(tx, workspaceId, true);
        const [{ last } = { last: null }] = await tx
          .select({ last: max(issueTypes.position) })
          .from(issueTypes)
          .where(eq(issueTypes.workspaceId, workspaceId));
        const [made] = await tx
          .insert(issueTypes)
          .values({
            workspaceId,
            name: body.name,
            icon: body.icon,
            colour: body.colour,
            description: body.description ?? null,
            templateId: body.templateId ?? null,
            position: last === null ? 0 : last + 1,
          })
          .returning({ id: issueTypes.id });
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId),
          eventType: 'issue_type.created',
          payload: { typeId: made!.id, name: body.name },
        });
        return made!.id;
      })
      .catch(nameTaken);
    await tell(request);
    return { type: await oneType(db, workspaceId, id) };
  });

  serve(app, contracts['issueTypes.update'], manage, async (request, { params, body }) => {
    const { workspaceId } = currentMembership(request);
    const before = await typeIn(request, params.typeId);
    if (body.templateId) await assertTemplateHere(db, workspaceId, body.templateId);
    await db
      .transaction(async (tx) => {
        await holdLock(tx, typesLockKey(workspaceId));
        const [current] = await tx
          .select()
          .from(issueTypes)
          .where(and(eq(issueTypes.id, before.id), eq(issueTypes.workspaceId, workspaceId)))
          .for('update');
        if (!current) throw ApiError.notFound('Type not found');
        // Put back into use, it counts again.
        if (body.archived === false && current.archived) await assertRoom(tx, workspaceId, false);
        await tx
          .update(issueTypes)
          .set(body)
          .where(and(eq(issueTypes.id, current.id), eq(issueTypes.workspaceId, workspaceId)));
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId),
          eventType: archiveEvent(current.archived, body.archived),
          payload: {
            typeId: current.id,
            name: body.name ?? current.name,
            ...(body.name && body.name !== current.name ? { from: current.name } : {}),
            fields: Object.keys(body).sort(),
          },
        });
      })
      .catch(nameTaken);
    await tell(request);
    return { type: await oneType(db, workspaceId, before.id) };
  });

  serve(app, contracts['issueTypes.reorder'], manage, async (request, { body }) => {
    const { workspaceId } = currentMembership(request);
    await db.transaction(async (tx) => {
      await holdLock(tx, typesLockKey(workspaceId));
      const kept = await tx
        .select({ id: issueTypes.id, position: issueTypes.position })
        .from(issueTypes)
        .where(eq(issueTypes.workspaceId, workspaceId));
      // Every one of the workspace's, each once: a list made before someone
      // added one is refused, not half applied.
      const wanted = orderedTypeIds(
        body.typeIds,
        kept.map((row) => row.id),
      );
      if (!wanted) {
        throw ApiError.conflict('The types changed meanwhile: order them again', 'stale_order');
      }
      const placeOf = new Map(kept.map((row) => [row.id, row.position]));
      const moved = wanted.filter((id, place) => placeOf.get(id) !== place);
      if (moved.length === 0) return;
      for (const id of moved) {
        await tx
          .update(issueTypes)
          .set({ position: wanted.indexOf(id) })
          .where(and(eq(issueTypes.id, id), eq(issueTypes.workspaceId, workspaceId)));
      }
      await recordAudit(tx, auditActor(request), {
        ...about(workspaceId),
        eventType: 'issue_type.reordered',
        payload: {},
      });
    });
    await tell(request);
    return { types: await typesOf(db, workspaceId) };
  });

  serve(app, contracts['issueTypes.forBoard'], manage, async (request, { params, body }) => {
    const { workspaceId } = currentMembership(request);
    const project = await loadProject(db, workspaceId, params.projectId, currentUser(request).id);
    const typeIds = body.typeIds.map((id) => id.toLowerCase());
    await assertTypesHere(db, workspaceId, typeIds);
    await db.transaction(async (tx) => {
      await tx
        .update(projects)
        .set({ typeIds, updatedAt: new Date() })
        .where(and(eq(projects.id, project.id), eq(projects.workspaceId, workspaceId)));
      await recordAudit(tx, auditActor(request), {
        workspaceId,
        entityType: 'project',
        entityId: project.id,
        eventType: 'project.issue_types_set',
        payload: { name: project.name, count: typeIds.length },
      });
    });
    await tell(request);
    return { typeIds };
  });
}

/** Archived or put back says so; any other change is an edit. */
function archiveEvent(was: boolean, asked: boolean | undefined) {
  if (asked === true && !was) return 'issue_type.archived';
  if (asked === false && was) return 'issue_type.restored';
  return 'issue_type.updated';
}
