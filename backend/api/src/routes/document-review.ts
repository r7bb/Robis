import {
  type Database,
  documents,
  documentVisibleTo,
  recordAudit,
  seats,
  seatTerms,
  type Tx,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { can, contracts, isUuid, ROLES } from '@robis/shared';
import { and, eq, exists, gte, inArray, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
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
  requirePicture,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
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
  const mineLimited = rateLimit({
    name: 'my-document-reviews',
    limit: MY_REVIEW_READS_PER_MINUTE,
    windowMs: 60_000,
  });

  serve(
    app,
    contracts['documents.reviewsMine'],
    { preHandler: [requireAuth, requirePicture, mineLimited] },
    async (request, { query: { on } }) => {
      const user = currentUser(request);
      if (user.kind === 'agent') return { documents: [] };
      return { documents: await myReviewsDue(db, user, on) };
    },
  );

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

/** Your day asks on load and now and then after: far more than a person reads. */
const MY_REVIEW_READS_PER_MINUTE = 30;

/** The most reviews Your day lists: past this, the list is not the place for them. */
const MY_REVIEWS_SHOWN = 20;

/**
 * Days past `on` a review may fall and still be listed: the two weeks
 * Your day counts as coming up, and a day either way, since the reader's
 * own day the cycle started may not be the server's.
 */
const MY_REVIEWS_AHEAD_DAYS = 16;

/** Roles that may mark a document reviewed. */
const REVIEWING_ROLES = ROLES.filter((role) => can(role, 'project:update'));

/**
 * The documents whose review falls due by about two weeks after `on`, in
 * every workspace `user` is in and may edit documents in (not where
 * two-factor is required until they have it), that are theirs to review: started by them, last reviewed by them,
 * or owned by a seat they hold on `on`. The reader's own day decides which
 * are due or coming up, so a day's margin is listed and Your day sorts it.
 */
async function myReviewsDue(db: Database, user: { id: string; hasTwoFactor: boolean }, on: string) {
  const dueAt = sql`${documents.reviewFrom} + make_interval(months => ${documents.reviewMonths}::int)`;
  const holdsOwnerSeat = exists(
    db
      .select({ one: sql`1` })
      .from(seatTerms)
      .innerJoin(seats, eq(seats.id, seatTerms.seatId))
      .where(
        and(
          eq(seatTerms.seatId, documents.ownerSeatId),
          eq(seatTerms.workspaceId, documents.workspaceId),
          eq(seatTerms.userId, user.id),
          lte(seatTerms.startsOn, on),
          gte(seatTerms.endsOn, on),
          isNull(seats.archivedAt),
        ),
      ),
  );
  const rows = await db
    .select({
      id: documents.id,
      title: documents.title,
      workspaceId: documents.workspaceId,
      workspaceName: workspaces.name,
      reviewMonths: documents.reviewMonths,
      reviewFrom: documents.reviewFrom,
      reviewedAt: documents.reviewedAt,
    })
    .from(documents)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, documents.workspaceId),
        eq(workspaceMembers.userId, user.id),
        // Never a guest, and so never a course's observer, which is always one.
        inArray(workspaceMembers.role, REVIEWING_ROLES),
      ),
    )
    .innerJoin(workspaces, eq(workspaces.id, documents.workspaceId))
    .where(
      and(
        isNotNull(documents.reviewMonths),
        eq(documents.draft, false),
        documentVisibleTo(user.id),
        user.hasTwoFactor ? undefined : eq(workspaces.requireTwoFactor, false),
        or(eq(documents.createdBy, user.id), eq(documents.reviewedBy, user.id), holdsOwnerSeat),
        sql`${dueAt} < ${on}::date + ${MY_REVIEWS_AHEAD_DAYS}::int`,
      ),
    )
    .orderBy(dueAt)
    .limit(MY_REVIEWS_SHOWN);
  return rows.flatMap((row) =>
    row.reviewMonths !== null && row.reviewFrom !== null
      ? [{ ...row, reviewMonths: row.reviewMonths, reviewFrom: row.reviewFrom }]
      : [],
  );
}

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
