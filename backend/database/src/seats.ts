import { and, eq, gte, inArray, isNull, lte, ne } from 'drizzle-orm';
import type { Executor } from './index.ts';
import { seats, seatTerms, users, workspaceMembers } from './schema.ts';

/**
 * Seats and terms (organization mode, O1), read by the API and, later, the
 * worker: who holds a seat on a given day.
 *
 * The model, for whoever builds on it (handover, motions, the calendar):
 * a seat's holder is never stored on the seat or on the work it owns. It is
 * the term in `seat_terms` covering the day asked about (both ends
 * included), one at a time per seat. Work owned by a seat carries only
 * `owner_seat_id`; the person it is shown as owned by is worked out here
 * when it is read, so starting a new term moves all of it at once and
 * leaves every issue, decision and document, and its history, untouched.
 * An archived seat has no holder, and nor does a term whose person is no
 * longer a member above guest here (`termHolderIsMember`): they are a
 * former holder and the seat is vacant, whatever the term's dates say.
 * `today` is a UTC calendar day (`seatToday`), passed in so a test can fix
 * the clock.
 */

/**
 * Join `workspace_members` on this condition to keep only terms whose
 * person is still a member of the workspace above guest, the same people
 * a seat may be given to. A member removed, made a guest, or whose account
 * has gone no longer holds the seat; their term is kept for the record.
 */
export function termHolderIsMember(workspaceId: string) {
  return and(
    eq(workspaceMembers.workspaceId, workspaceId),
    eq(workspaceMembers.userId, seatTerms.userId),
    ne(workspaceMembers.role, 'GUEST'),
  );
}

/** Who holds a seat on a day, by name; null for a holder whose account has gone. */
export type SeatHolder = {
  termId: string;
  userId: string | null;
  name: string | null;
  startsOn: string;
  endsOn: string;
};

/**
 * The holder of each of a workspace's seats in use on `today`, by seat id;
 * a seat nobody holds that day is not in the map. Only the seats named,
 * when `seatIds` is given.
 */
export async function seatHolders(
  db: Executor,
  workspaceId: string,
  today: string,
  seatIds?: readonly string[],
): Promise<Map<string, SeatHolder>> {
  if (seatIds && seatIds.length === 0) return new Map();
  const rows = await db
    .select({
      seatId: seatTerms.seatId,
      termId: seatTerms.id,
      userId: seatTerms.userId,
      name: users.name,
      startsOn: seatTerms.startsOn,
      endsOn: seatTerms.endsOn,
    })
    .from(seatTerms)
    .innerJoin(seats, and(eq(seats.id, seatTerms.seatId), eq(seats.workspaceId, workspaceId)))
    .innerJoin(workspaceMembers, termHolderIsMember(workspaceId))
    .leftJoin(users, eq(users.id, seatTerms.userId))
    .where(
      and(
        eq(seatTerms.workspaceId, workspaceId),
        lte(seatTerms.startsOn, today),
        gte(seatTerms.endsOn, today),
        // An archived seat has no holder, whatever its terms said.
        isNull(seats.archivedAt),
        seatIds ? inArray(seatTerms.seatId, [...seatIds]) : undefined,
      ),
    );
  return new Map(rows.map(({ seatId, ...holder }) => [seatId, holder]));
}

/** A seat that owns something, as the work shows it: its name and who holds it today. */
export type SeatOwner = {
  id: string;
  name: string;
  archived: boolean;
  holderId: string | null;
  holderName: string | null;
};

/**
 * The seat owning an issue, decision or document, with its holder on
 * `today`, for the item's own page: "Treasurer (Dana)". Null when the item
 * has no seat, or names one that is not this workspace's.
 */
export async function seatOwnerOf(
  db: Executor,
  workspaceId: string,
  seatId: string | null,
  today: string,
): Promise<SeatOwner | null> {
  if (!seatId) return null;
  const [seat] = await db
    .select({ id: seats.id, name: seats.name, archivedAt: seats.archivedAt })
    .from(seats)
    .where(and(eq(seats.id, seatId), eq(seats.workspaceId, workspaceId)));
  if (!seat) return null;
  const holder = (await seatHolders(db, workspaceId, today, [seat.id])).get(seat.id);
  return {
    id: seat.id,
    name: seat.name,
    archived: seat.archivedAt !== null,
    holderId: holder?.userId ?? null,
    holderName: holder?.name ?? null,
  };
}
