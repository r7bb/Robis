import {
  type Database,
  documents,
  documentVisibleTo,
  recordAudit,
  type Tx,
  users,
} from '@robis/database';
import { contracts, isUuid } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { assertMinutesAllow } from '../minutes/store.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { DOCUMENT_COLUMNS } from './document-columns.ts';

/**
 * Review dates for documents: how often a page is read again, and marking
 * it reviewed. Anyone who may rename a document may set its cycle and mark
 * it reviewed; a draft is its writer's alone and has no review, and
 * approved minutes keep the record they were approved under.
 *
 * Neither touches `updated_at`: a review is not a change to what it says.
 */
export async function documentReviewRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  serve(
    app,
    contracts['documents.review'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { documentId }, body: { everyMonths } }) => {
      const { workspaceId } = currentMembership(request);
      const document = await db.transaction(async (tx) => {
        const before = await lockReviewable(tx, request, documentId);
        if (before.reviewMonths === everyMonths) return before;
        const [row] = await tx
          .update(documents)
          .set({
            reviewMonths: everyMonths,
            // Changing the months keeps the cycle's start; stopping clears it.
            reviewFrom: everyMonths === null ? null : (before.reviewFrom ?? new Date()),
          })
          .where(and(eq(documents.id, documentId), eq(documents.workspaceId, workspaceId)))
          .returning(DOCUMENT_COLUMNS);
        if (!row) throw notFound();
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document',
          entityId: documentId,
          eventType: 'document.review_set',
          payload: { title: row.title, from: before.reviewMonths, to: everyMonths },
        });
        return row;
      });
      return { document };
    },
  );

  serve(
    app,
    contracts['documents.reviewed'],
    { preHandler: [requireAuth, requireMembership(db, 'project:update')] },
    async (request, { params: { documentId } }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const document = await db.transaction(async (tx) => {
        const before = await lockReviewable(tx, request, documentId);
        if (before.reviewMonths === null) {
          throw ApiError.conflict('This document has no review cycle', 'no_review_cycle');
        }
        const now = new Date();
        const [row] = await tx
          .update(documents)
          .set({ reviewFrom: now, reviewedAt: now, reviewedBy: user.id })
          .where(and(eq(documents.id, documentId), eq(documents.workspaceId, workspaceId)))
          .returning(DOCUMENT_COLUMNS);
        if (!row) throw notFound();
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'document',
          entityId: documentId,
          eventType: 'document.reviewed',
          payload: { title: row.title },
        });
        return row;
      });
      return { document };
    },
  );
}

const notFound = () => ApiError.notFound('Document not found');

/**
 * The document, locked for the change, if the caller can see it and it
 * may carry a review: published, and not approved minutes.
 */
async function lockReviewable(tx: Tx, request: FastifyRequest, documentId: string) {
  if (!isUuid(documentId)) throw notFound();
  const { workspaceId } = currentMembership(request);
  const [row] = await tx
    .select(DOCUMENT_COLUMNS)
    .from(documents)
    .where(
      and(
        eq(documents.id, documentId),
        eq(documents.workspaceId, workspaceId),
        documentVisibleTo(currentUser(request).id),
      ),
    )
    .for('update');
  if (!row) throw notFound();
  if (row.draft) {
    throw ApiError.conflict('Publish it before setting reviews', 'draft_not_reviewed');
  }
  await assertMinutesAllow(tx, workspaceId, documentId);
  return row;
}

/** The name of who last reviewed a document, while their account lasts. */
export async function reviewerName(
  db: Database,
  workspaceId: string,
  documentId: string,
): Promise<string | null> {
  const [row] = await db
    .select({ name: users.name })
    .from(documents)
    .innerJoin(users, eq(users.id, documents.reviewedBy))
    .where(and(eq(documents.id, documentId), eq(documents.workspaceId, workspaceId)));
  return row?.name ?? null;
}
