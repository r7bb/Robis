import { type Database, publishEvent, seatOwnerOf, users } from '@robis/database';
import { can, contracts, isLocale, isUuid, seatToday } from '@robis/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { requireSeats } from '../organization/store.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { handoversOfSeat } from '../seat-handovers/store.ts';
import { setSeatOwner, tellOwnerSet } from '../seats/owner.ts';
import { binderOf, oneSeat, oneTerm, ownedBy, seatIn, seatList, termsOf } from '../seats/store.ts';
import {
  archiveSeat,
  createSeat,
  endTerm,
  moveSeat,
  startTerm,
  updateSeat,
} from '../seats/write.ts';

/** Seat and term changes one person makes in a minute: far more than any board meeting needs. */
const WRITES_PER_MINUTE = 30;

/** Whether the reader may manage seats: an admin's or owner's, never an agent's. */
function mayManage(request: FastifyRequest) {
  return (
    can(currentMembership(request).role, 'seat:manage') && currentUser(request).kind !== 'agent'
  );
}

/** The maker's language, for the words their seat's binder starts with. */
export async function localeOf(db: Database, userId: string) {
  const [row] = await db.select({ locale: users.locale }).from(users).where(eq(users.id, userId));
  return isLocale(row?.locale) ? row.locale : 'en';
}

/**
 * Seats and terms (organization mode, O1) and binders (O2). Every member,
 * guest and observer reads the seats and who holds them (`seat:read`);
 * admins and owners add, change and archive seats and start and end terms
 * (`seat:manage`); whoever may change an issue, decision or document gives
 * it to a seat. A stranger finds no workspace (404). Every query is held to
 * the caller's workspace, and what a seat owns is listed only as far as
 * the reader may read it.
 */
export async function seatRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const limited = rateLimit({ name: 'seats', limit: WRITES_PER_MINUTE, windowMs: 60_000 });
  const reading = [requireAuth, requireMembership(db, 'seat:read'), requireSeats(db)];
  const managing = [requireAuth, requireMembership(db, 'seat:manage'), requireSeats(db), limited];

  serve(app, contracts['seats.list'], { preHandler: reading }, async (request) => {
    const { workspaceId } = currentMembership(request);
    return { seats: await seatList(db, workspaceId, seatToday()), mayManage: mayManage(request) };
  });

  serve(app, contracts['seats.create'], { preHandler: managing }, async (request, { body }) => {
    const { workspaceId } = currentMembership(request);
    const user = currentUser(request);
    const locale = await localeOf(db, user.id);
    const made = await db.transaction((tx) =>
      createSeat(
        tx,
        { ...auditActor(request), id: user.id },
        { workspaceId, user, locale, input: body },
      ),
    );
    await publishEvent(db, {
      type: 'document.created',
      workspaceId,
      documentId: made.binderId,
      actorId: user.id,
    });
    return { seat: await oneSeat(db, workspaceId, made.seat.id, seatToday()) };
  });

  serve(
    app,
    contracts['seats.get'],
    { preHandler: reading },
    async (request, { params: { seatId } }) => {
      const { workspaceId } = currentMembership(request);
      const viewerId = currentUser(request).id;
      const today = seatToday();
      const seat = await oneSeat(db, workspaceId, seatId, today);
      const [terms, owns, binder, handovers] = await Promise.all([
        termsOf(db, workspaceId, seat, today),
        ownedBy(db, workspaceId, seat.id, viewerId),
        binderOf(db, workspaceId, seat.binderDocumentId, viewerId),
        handoversOfSeat(db, workspaceId, seat.id),
      ]);
      return { seat, terms, owns, binder, handovers, mayManage: mayManage(request) };
    },
  );

  serve(
    app,
    contracts['seats.update'],
    { preHandler: managing },
    async (request, { params: { seatId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const row = await seatIn(db, workspaceId, seatId);
      await db.transaction((tx) =>
        updateSeat(tx, auditActor(request), { workspaceId, seatId: row.id, input: body }),
      );
      return { seat: await oneSeat(db, workspaceId, row.id, seatToday()) };
    },
  );

  serve(
    app,
    contracts['seats.archive'],
    { preHandler: managing },
    async (request, { params: { seatId } }) => {
      const { workspaceId } = currentMembership(request);
      const today = seatToday();
      const row = await seatIn(db, workspaceId, seatId);
      await db.transaction((tx) =>
        archiveSeat(tx, auditActor(request), { workspaceId, seatId: row.id, today }),
      );
      return { seat: await oneSeat(db, workspaceId, row.id, today) };
    },
  );

  serve(
    app,
    contracts['seats.move'],
    { preHandler: managing },
    async (request, { params: { seatId }, body: { direction } }) => {
      const { workspaceId } = currentMembership(request);
      const row = await seatIn(db, workspaceId, seatId);
      await db.transaction((tx) =>
        moveSeat(tx, auditActor(request), { workspaceId, seatId: row.id, direction }),
      );
      return { seats: await seatList(db, workspaceId, seatToday()) };
    },
  );

  serve(
    app,
    contracts['seats.startTerm'],
    { preHandler: managing },
    async (request, { params: { seatId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const user = currentUser(request);
      const today = seatToday();
      const row = await seatIn(db, workspaceId, seatId);
      const termId = await db.transaction((tx) =>
        startTerm(
          tx,
          { ...auditActor(request), id: user.id },
          {
            workspaceId,
            seatId: row.id,
            userId: body.userId,
            startsOn: body.startsOn ?? today,
            ...(body.endsOn ? { endsOn: body.endsOn } : {}),
            pastLimit: body.pastLimit ?? false,
          },
        ),
      );
      const seat = await oneSeat(db, workspaceId, row.id, today);
      return { seat, term: await oneTerm(db, workspaceId, seat, termId, today) };
    },
  );

  serve(
    app,
    contracts['seats.endTerm'],
    { preHandler: managing },
    async (request, { params: { seatId, termId }, body }) => {
      const { workspaceId } = currentMembership(request);
      const today = seatToday();
      const row = await seatIn(db, workspaceId, seatId);
      // Read first, so a term id that is not this seat's is a 404 before anything is locked.
      const term = await oneTerm(db, workspaceId, row, termIdOf(termId), today);
      await db.transaction((tx) =>
        endTerm(tx, auditActor(request), {
          workspaceId,
          seatId: row.id,
          termId: term.id,
          endsOn: body.endsOn ?? today,
        }),
      );
      const seat = await oneSeat(db, workspaceId, row.id, today);
      return { seat, term: await oneTerm(db, workspaceId, seat, term.id, today) };
    },
  );

  serve(
    app,
    contracts['seats.setOwner'],
    { preHandler: [requireAuth, requireMembership(db, 'seat:read'), requireSeats(db), limited] },
    async (request, { body }) => {
      const { workspaceId, role } = currentMembership(request);
      const user = currentUser(request);
      const asker = { id: user.id, role, agent: user.kind === 'agent' };
      const told = await db.transaction((tx) =>
        setSeatOwner(tx, auditActor(request), asker, {
          workspaceId,
          kind: body.kind,
          itemId: body.id,
          seatId: body.seatId,
        }),
      );
      await tellOwnerSet(db, { workspaceId, actorId: user.id, ...told });
      return { ownerSeat: await seatOwnerOf(db, workspaceId, body.seatId, seatToday()) };
    },
  );
}

/** A term id from a path: one that is not a uuid is simply not here. */
function termIdOf(termId: string): string {
  if (!isUuid(termId)) throw ApiError.notFound('Term not found');
  return termId;
}
