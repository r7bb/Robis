import { type Database, publishEvent, type Tx } from '@robis/database';
import { can } from '@robis/shared';
import type { FastifyRequest } from 'fastify';
import { ApiError } from '../errors.ts';
import { auditActor, currentMembership, currentUser } from '../plugins/authz.ts';
import { type ConfirmDocument, confirmDocument, roundView } from './store.ts';

/**
 * What every read and confirm route asks of its request: whether the
 * caller may manage rounds, the round as they read it, and a change made
 * with the document locked, after which open pages read it again.
 */

export type Change = (
  tx: Tx,
  at: { workspaceId: string; document: ConfirmDocument },
) => Promise<unknown>;

/** Whether the caller may manage rounds: may edit documents, and is a person. */
function canManage(request: FastifyRequest): boolean {
  const { role } = currentMembership(request);
  return can(role, 'project:update') && currentUser(request).kind !== 'agent';
}

export function assertManager(request: FastifyRequest) {
  if (!canManage(request)) {
    throw ApiError.forbidden('Only someone who may edit this document asks people to confirm it');
  }
}

/** The caller as the trail names them, with their id. */
export const actorOf = (request: FastifyRequest) => ({
  ...auditActor(request),
  id: currentUser(request).id,
});

/** The document as the caller may open it, or a 404. */
export function callerDocument(db: Database, request: FastifyRequest, documentId: string) {
  const { workspaceId } = currentMembership(request);
  return confirmDocument(db, { workspaceId, documentId, viewerId: currentUser(request).id });
}

/** The round as the caller now reads it. */
export async function answer(db: Database, request: FastifyRequest, documentId: string) {
  const { workspaceId } = currentMembership(request);
  const document = await callerDocument(db, request, documentId);
  return roundView(db, document, {
    id: currentUser(request).id,
    workspaceId,
    canManage: canManage(request),
  });
}

/** Make a change with the document locked, tell open pages, and answer with the round. */
export async function changed(
  db: Database,
  request: FastifyRequest,
  documentId: string,
  change: Change,
) {
  const { workspaceId } = currentMembership(request);
  const viewerId = currentUser(request).id;
  await db.transaction(async (tx) => {
    const at = { workspaceId, documentId, viewerId };
    const document = await confirmDocument(tx, at, { lock: true });
    await change(tx, { workspaceId, document });
  });
  await publishEvent(db, { type: 'document_confirmations.changed', workspaceId, actorId: null });
  return answer(db, request, documentId);
}
