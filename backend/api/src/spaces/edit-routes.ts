import { type Database, pgErrorCode, recordAudit, spaces, UNIQUE_VIOLATION } from '@robis/database';
import { contracts } from '@robis/shared';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { auditActor, currentMembership, requireAuth, requireMembership } from '../plugins/authz.ts';
import { spaceIn } from './wire.ts';

type Notify = (request: FastifyRequest, spaceId: string, threadId: string | null) => Promise<void>;

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
type Change = { name?: string | undefined; description?: string | undefined };
type Edited = { space: { id: string; name: string; description: string }; changed: boolean };

/**
 * Reads the space with its row locked, so two admins editing at once each
 * change what they meant to and the audit says truly what it was before.
 */
async function editUnderLock(
  tx: Transaction,
  request: FastifyRequest,
  workspaceId: string,
  spaceId: string,
  body: Change,
): Promise<Edited> {
  const [before] = await tx.select().from(spaces).where(eq(spaces.id, spaceId)).for('update');
  if (!before) throw ApiError.notFound('Space not found');
  const after = {
    name: body.name ?? before.name,
    description: body.description ?? before.description,
  };
  const renamed = after.name !== before.name;
  const described = after.description !== before.description;
  if (!renamed && !described) return { space: { id: before.id, ...after }, changed: false };
  await tx.update(spaces).set(after).where(eq(spaces.id, before.id));
  await recordAudit(tx, auditActor(request), {
    workspaceId,
    entityType: 'space',
    entityId: before.id,
    eventType: 'space.updated',
    payload: {
      name: before.name,
      ...(renamed ? { renamedTo: after.name } : {}),
      ...(described ? { descriptionChanged: true } : {}),
    },
  });
  return { space: { id: before.id, ...after }, changed: true };
}

/**
 * Renaming a space or changing its description, and archiving it or opening
 * it again: for admins, who moderate spaces. The name stays unique in the workspace, whatever the case, and
 * the change is audited with what it was before.
 */
export async function spaceEditRoutes(
  app: FastifyInstance,
  opts: { db: Database; notify: Notify; writeLimit: preHandlerHookHandler },
) {
  const { db, notify, writeLimit } = opts;

  serve(
    app,
    contracts['spaces.update'],
    { preHandler: [requireAuth, requireMembership(db, 'post:delete_any'), writeLimit] },
    async (request, { params: { spaceId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const found = await spaceIn(db, workspaceId, spaceId);
      try {
        const { space, changed } = await db.transaction((tx) =>
          editUnderLock(tx, request, workspaceId, found.id, body),
        );
        if (changed) await notify(request, space.id, null);
        return { space };
      } catch (error) {
        if (pgErrorCode(error) === UNIQUE_VIOLATION) {
          throw ApiError.conflict('There is a space by that name already', 'space_exists');
        }
        throw error;
      }
    },
  );

  const admins = [requireAuth, requireMembership(db, 'post:delete_any'), writeLimit];

  serve(app, contracts['spaces.archive'], { preHandler: admins }, async (request, { params }) => {
    const { workspaceId } = currentMembership(request);
    const space = await spaceIn(db, workspaceId, params.spaceId);
    if (space.archivedAt) return { archivedAt: space.archivedAt };
    const archivedAt = new Date();
    const changed = await db.transaction(async (tx) => {
      // Only the call that finds it open archives it, so two at once audit once.
      const rows = await tx
        .update(spaces)
        .set({ archivedAt })
        .where(and(eq(spaces.id, space.id), isNull(spaces.archivedAt)))
        .returning({ archivedAt: spaces.archivedAt });
      if (rows.length === 0) return null;
      await recordAudit(tx, auditActor(request), {
        workspaceId,
        entityType: 'space',
        entityId: space.id,
        eventType: 'space.archived',
        payload: { name: space.name },
      });
      return rows[0]!.archivedAt;
    });
    if (changed) await notify(request, space.id, null);
    return { archivedAt: changed ?? (await spaceIn(db, workspaceId, space.id)).archivedAt! };
  });

  serve(app, contracts['spaces.unarchive'], { preHandler: admins }, async (request, { params }) => {
    const { workspaceId } = currentMembership(request);
    const space = await spaceIn(db, workspaceId, params.spaceId);
    if (!space.archivedAt) return undefined;
    const opened = await db.transaction(async (tx) => {
      const rows = await tx
        .update(spaces)
        .set({ archivedAt: null })
        .where(and(eq(spaces.id, space.id), isNotNull(spaces.archivedAt)))
        .returning({ id: spaces.id });
      if (rows.length === 0) return false;
      await recordAudit(tx, auditActor(request), {
        workspaceId,
        entityType: 'space',
        entityId: space.id,
        eventType: 'space.unarchived',
        payload: { name: space.name },
      });
      return true;
    });
    if (opened) await notify(request, space.id, null);
    return undefined;
  });
}
