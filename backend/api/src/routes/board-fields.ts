import { randomUUID } from 'node:crypto';
import {
  boardFields,
  type Database,
  type Executor,
  holdLock,
  issueFieldValues,
  pgErrorCode,
  publishEvent,
  recordAudit,
  type Tx,
} from '@robis/database';
import {
  BOARD_FIELDS_MAX,
  BOARD_FIELDS_ON_CARD_MAX,
  CHOICE_FIELD_KINDS,
  contracts,
  type FieldOption,
  type FieldOptionsInput,
  isUuid,
  withOptionIds,
} from '@robis/shared';
import { and, asc, count, eq, max, ne, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { dropGoneChoices, fieldLike } from '../issues/field-values.ts';
import { assertTypesHere } from '../issues/types.ts';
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
 * A board's own fields (board-fields.ts in the contracts): read by anyone
 * who may read the board; made, changed, ordered and deleted by whoever
 * may set the board's rules. Deleting one takes every issue's value for it.
 */

const UNIQUE_VIOLATION = '23505';

/** How many changes to a board's fields one person makes in a minute. */
const CHANGES_PER_MINUTE = 60;

/** Changes to one board's fields, one at a time: the count, the order, the cards. */
const lockKey = (projectId: string) => `board-fields:${projectId}`;

/** A field as the API answers with it, with how many of the board's issues have a value. */
const FIELD_ROW = {
  id: boardFields.id,
  projectId: boardFields.projectId,
  name: boardFields.name,
  kind: boardFields.kind,
  description: boardFields.description,
  options: boardFields.options,
  min: boardFields.numberMin,
  max: boardFields.numberMax,
  required: boardFields.required,
  onCard: boardFields.onCard,
  position: boardFields.position,
  typeIds: boardFields.typeIds,
  createdAt: boardFields.createdAt,
  issues: sql<number>`(select count(*) from ${issueFieldValues} v where v.field_id = ${boardFields}.id)::int`,
};

/** A board's fields in their order, or only the one named. */
async function fieldsOf(db: Executor, workspaceId: string, projectId: string, onlyId?: string) {
  return db
    .select(FIELD_ROW)
    .from(boardFields)
    .where(
      and(
        eq(boardFields.workspaceId, workspaceId),
        eq(boardFields.projectId, projectId),
        onlyId ? eq(boardFields.id, onlyId) : undefined,
      ),
    )
    .orderBy(asc(boardFields.position), asc(boardFields.createdAt));
}

async function oneField(db: Executor, workspaceId: string, projectId: string, id: string) {
  const [field] = await fieldsOf(db, workspaceId, projectId, id);
  // Deleted by someone else in the moment between.
  if (!field) throw ApiError.notFound('Field not found');
  return field;
}

/** A name another of the board's fields has, in any case, as the conflict the client shows. */
function nameTaken(error: unknown): never {
  if (pgErrorCode(error) === UNIQUE_VIOLATION) {
    throw ApiError.conflict('This board has a field with that name already', 'field_exists');
  }
  throw error;
}

/** Choices only for a kind that offers them; ids kept for those the field had. */
function choicesFor(
  kind: string,
  sent: FieldOptionsInput | undefined,
  had: readonly FieldOption[],
): FieldOption[] | undefined {
  if (sent === undefined) return undefined;
  if (!CHOICE_FIELD_KINDS.includes(kind as never)) {
    if (sent.length === 0) return [];
    throw ApiError.badRequest('Only a select field offers choices', 'bad_options');
  }
  const options = withOptionIds(sent, had, randomUUID);
  if (!options) throw ApiError.badRequest('That choice is not one of this field’s', 'bad_options');
  return options;
}

/** Bounds only for a number field. */
function boundsFor(kind: string, body: { min?: number | null; max?: number | null }) {
  const asked = body.min !== undefined || body.max !== undefined;
  if (!asked) return {};
  if (kind !== 'number' && (body.min != null || body.max != null)) {
    throw ApiError.badRequest('Only a number field has a lowest and highest', 'bad_bounds');
  }
  return {
    ...(body.min !== undefined ? { numberMin: body.min } : {}),
    ...(body.max !== undefined ? { numberMax: body.max } : {}),
  };
}

/** At most two of a board's fields on its cards, counted under the board's lock. */
async function assertRoomOnCard(tx: Tx, projectId: string, exceptId?: string) {
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(boardFields)
    .where(
      and(
        eq(boardFields.projectId, projectId),
        eq(boardFields.onCard, true),
        exceptId ? ne(boardFields.id, exceptId) : undefined,
      ),
    );
  if (n >= BOARD_FIELDS_ON_CARD_MAX) {
    throw ApiError.conflict(
      `A board’s cards show at most ${BOARD_FIELDS_ON_CARD_MAX} fields`,
      'too_many_on_card',
    );
  }
}

const about = (workspaceId: string, projectId: string) => ({
  workspaceId,
  entityType: 'project',
  entityId: projectId,
});

/** Everyone looking at the workspace hears it: the board on show reads its fields again. */
function tellBoard(db: Database, request: FastifyRequest, projectId: string) {
  return publishEvent(db, {
    type: 'board_fields.changed',
    workspaceId: currentMembership(request).workspaceId,
    projectId,
    actorId: currentUser(request).id,
  });
}

export async function boardFieldRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const manage = {
    preHandler: [
      requireAuth,
      requireMembership(db, 'project:update'),
      rateLimit({ name: 'board-fields', limit: CHANGES_PER_MINUTE, windowMs: 60_000 }),
    ],
  };

  async function fieldIn(request: FastifyRequest, fieldId: string) {
    const { workspaceId } = currentMembership(request);
    if (!isUuid(fieldId)) throw ApiError.notFound('Field not found');
    const [row] = await db
      .select()
      .from(boardFields)
      .where(and(eq(boardFields.id, fieldId), eq(boardFields.workspaceId, workspaceId)));
    if (!row) throw ApiError.notFound('Field not found');
    return row;
  }

  serve(
    app,
    contracts['boardFields.list'],
    { preHandler: [requireAuth, requireMembership(db, 'issue:read')] },
    async (request, { params: { projectId } }) => {
      const { workspaceId } = currentMembership(request);
      const project = await loadProject(db, workspaceId, projectId, currentUser(request).id);
      return { fields: await fieldsOf(db, workspaceId, project.id) };
    },
  );

  serve(app, contracts['boardFields.create'], manage, async (request, { params, body }) => {
    const { workspaceId } = currentMembership(request);
    const project = await loadProject(db, workspaceId, params.projectId, currentUser(request).id);
    const options = choicesFor(body.kind, body.options, []) ?? [];
    const bounds = boundsFor(body.kind, body);
    const typeIds = (body.typeIds ?? []).map((typeId) => typeId.toLowerCase());
    await assertTypesHere(db, workspaceId, typeIds);
    const id = await db
      .transaction(async (tx) => {
        // One at a time per board, so two added at once cannot both pass
        // the count, nor take the same place at the end.
        await holdLock(tx, lockKey(project.id));
        const [{ n } = { n: 0 }] = await tx
          .select({ n: count() })
          .from(boardFields)
          .where(eq(boardFields.projectId, project.id));
        if (n >= BOARD_FIELDS_MAX) {
          throw ApiError.conflict(`A board keeps at most ${BOARD_FIELDS_MAX} fields`, 'too_many');
        }
        if (body.onCard) await assertRoomOnCard(tx, project.id);
        const [{ last } = { last: null }] = await tx
          .select({ last: max(boardFields.position) })
          .from(boardFields)
          .where(eq(boardFields.projectId, project.id));
        const [made] = await tx
          .insert(boardFields)
          .values({
            workspaceId,
            projectId: project.id,
            name: body.name,
            kind: body.kind,
            description: body.description ?? null,
            options,
            ...bounds,
            required: body.required ?? false,
            onCard: body.onCard ?? false,
            typeIds,
            position: last === null ? 0 : last + 1,
          })
          .returning({ id: boardFields.id });
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId, project.id),
          eventType: 'board_field.created',
          payload: { fieldId: made!.id, name: body.name, kind: body.kind },
        });
        return made!.id;
      })
      .catch(nameTaken);
    await tellBoard(db, request, project.id);
    return { field: await oneField(db, workspaceId, project.id, id) };
  });

  serve(app, contracts['boardFields.update'], manage, async (request, { params, body }) => {
    const { workspaceId } = currentMembership(request);
    const before = await fieldIn(request, params.fieldId);
    const { min: _min, max: _max, options: sentOptions, typeIds: sentTypes, ...rest } = body;
    const typeIds = sentTypes?.map((typeId) => typeId.toLowerCase());
    if (typeIds) await assertTypesHere(db, workspaceId, typeIds);
    const plain = { ...rest, ...(typeIds ? { typeIds } : {}) };
    await db
      .transaction(async (tx) => {
        await holdLock(tx, lockKey(before.projectId));
        // Read again under the lock: choices kept are those it has now.
        const [current] = await tx
          .select()
          .from(boardFields)
          .where(and(eq(boardFields.id, before.id), eq(boardFields.workspaceId, workspaceId)))
          .for('update');
        if (!current) throw ApiError.notFound('Field not found');
        const options = choicesFor(current.kind, sentOptions, current.options);
        const bounds = boundsFor(current.kind, body);
        const low = bounds.numberMin !== undefined ? bounds.numberMin : current.numberMin;
        const high = bounds.numberMax !== undefined ? bounds.numberMax : current.numberMax;
        if (low !== null && high !== null && low > high) {
          throw ApiError.badRequest('The lowest must not be above the highest', 'bad_bounds');
        }
        if (body.onCard && !current.onCard)
          await assertRoomOnCard(tx, current.projectId, current.id);
        const [changed] = await tx
          .update(boardFields)
          .set({ ...plain, ...bounds, ...(options ? { options } : {}) })
          .where(and(eq(boardFields.id, current.id), eq(boardFields.workspaceId, workspaceId)))
          .returning();
        if (!changed) throw ApiError.notFound('Field not found');
        if (options) await dropGoneChoices(tx, workspaceId, fieldLike(changed));
        const name = body.name ?? current.name;
        await recordAudit(tx, auditActor(request), {
          ...about(workspaceId, current.projectId),
          eventType: 'board_field.updated',
          payload: {
            fieldId: current.id,
            name,
            ...(name !== current.name ? { from: current.name } : {}),
            fields: Object.keys(body).sort(),
          },
        });
      })
      .catch(nameTaken);
    await tellBoard(db, request, before.projectId);
    return { field: await oneField(db, workspaceId, before.projectId, before.id) };
  });

  serve(app, contracts['boardFields.reorder'], manage, async (request, { params, body }) => {
    const { workspaceId } = currentMembership(request);
    const project = await loadProject(db, workspaceId, params.projectId, currentUser(request).id);
    const wanted = body.fieldIds.map((id) => id.toLowerCase());
    await db.transaction(async (tx) => {
      await holdLock(tx, lockKey(project.id));
      const kept = await tx
        .select({ id: boardFields.id, position: boardFields.position })
        .from(boardFields)
        .where(
          and(eq(boardFields.workspaceId, workspaceId), eq(boardFields.projectId, project.id)),
        );
      const known = new Set(kept.map((row) => row.id));
      // Every one of the board's, each once and nothing else: a list made
      // before someone added or deleted one is refused, not half applied.
      if (wanted.length !== known.size || wanted.some((id) => !known.has(id))) {
        throw ApiError.conflict('The fields changed meanwhile: order them again', 'stale_order');
      }
      const placeOf = new Map(kept.map((row) => [row.id, row.position]));
      const moved = wanted.filter((id, place) => placeOf.get(id) !== place);
      if (moved.length === 0) return;
      for (const id of moved) {
        await tx
          .update(boardFields)
          .set({ position: wanted.indexOf(id) })
          .where(and(eq(boardFields.id, id), eq(boardFields.workspaceId, workspaceId)));
      }
      await recordAudit(tx, auditActor(request), {
        ...about(workspaceId, project.id),
        eventType: 'board_field.reordered',
        payload: { name: project.name },
      });
    });
    await tellBoard(db, request, project.id);
    return { fields: await fieldsOf(db, workspaceId, project.id) };
  });

  serve(app, contracts['boardFields.remove'], manage, async (request, { params }) => {
    const { workspaceId } = currentMembership(request);
    const row = await fieldIn(request, params.fieldId);
    await db.transaction(async (tx) => {
      await holdLock(tx, lockKey(row.projectId));
      const [{ n } = { n: 0 }] = await tx
        .select({ n: count() })
        .from(issueFieldValues)
        .where(
          and(eq(issueFieldValues.fieldId, row.id), eq(issueFieldValues.workspaceId, workspaceId)),
        );
      // Its values go with it (the reference cascades).
      const [gone] = await tx
        .delete(boardFields)
        .where(and(eq(boardFields.id, row.id), eq(boardFields.workspaceId, workspaceId)))
        .returning({ id: boardFields.id });
      if (!gone) throw ApiError.notFound('Field not found');
      await recordAudit(tx, auditActor(request), {
        ...about(workspaceId, row.projectId),
        eventType: 'board_field.deleted',
        payload: { fieldId: row.id, name: row.name, kind: row.kind, issues: n },
      });
    });
    await tellBoard(db, request, row.projectId);
    return undefined;
  });
}
