import {
  type Executor,
  seats,
  seatTerms,
  termHolderIsMember,
  users,
  workspaceMembers,
} from '@robis/database';
import { and, asc, eq, gte, isNull, lte } from 'drizzle-orm';

/**
 * A workspace's voting seats on some days, each with its holder that day,
 * in two queries however many days are asked: what the meetings list
 * reads for quorum ahead of each meeting, and what `votingSeats` reads
 * for one day. A holder is a person still a member above guest whose
 * term covers the day (`termHolderIsMember`); a seat held by an agent, by
 * a former member, or by nobody that day has no holder. Archived seats
 * are left out. Days are UTC calendar days (`seatToday`).
 */

/** A voting seat on a day, with its holder; null where nobody holds it. */
export type DaySeat = { seatId: string; seatName: string; userId: string | null };

type Term = { seatId: string; userId: string; startsOn: string; endsOn: string };

/** Who holds the seat on `day`, by its terms; null for nobody. */
function holderOn(terms: readonly Term[], seatId: string, day: string): string | null {
  const term = terms.find(
    (one) => one.seatId === seatId && one.startsOn <= day && day <= one.endsOn,
  );
  return term?.userId ?? null;
}

/** Terms of voting seats in use, held by a person still a member, overlapping `[first, last]`. */
async function termsBetween(
  db: Executor,
  workspaceId: string,
  first: string,
  last: string,
): Promise<Term[]> {
  const rows = await db
    .select({
      seatId: seatTerms.seatId,
      userId: seatTerms.userId,
      startsOn: seatTerms.startsOn,
      endsOn: seatTerms.endsOn,
    })
    .from(seatTerms)
    .innerJoin(seats, and(eq(seats.id, seatTerms.seatId), eq(seats.workspaceId, workspaceId)))
    .innerJoin(workspaceMembers, termHolderIsMember(workspaceId))
    .innerJoin(users, and(eq(users.id, seatTerms.userId), eq(users.kind, 'human')))
    .where(
      and(
        eq(seatTerms.workspaceId, workspaceId),
        eq(seats.voting, true),
        isNull(seats.archivedAt),
        lte(seatTerms.startsOn, last),
        gte(seatTerms.endsOn, first),
      ),
    );
  return rows.flatMap((row) => (row.userId === null ? [] : [{ ...row, userId: row.userId }]));
}

/** The voting seats on each of `days`, by name, vacant ones with a null holder. */
export async function votingSeatsOnDays(
  db: Executor,
  workspaceId: string,
  days: readonly string[],
): Promise<Map<string, DaySeat[]>> {
  if (days.length === 0) return new Map();
  const sorted = [...days].sort();
  const [inUse, terms] = await Promise.all([
    db
      .select({ id: seats.id, name: seats.name })
      .from(seats)
      .where(
        and(eq(seats.workspaceId, workspaceId), eq(seats.voting, true), isNull(seats.archivedAt)),
      )
      .orderBy(asc(seats.name), asc(seats.id)),
    termsBetween(db, workspaceId, sorted[0]!, sorted.at(-1)!),
  ]);
  return new Map(
    days.map((day) => [
      day,
      inUse.map((seat) => ({
        seatId: seat.id,
        seatName: seat.name,
        userId: holderOn(terms, seat.id, day),
      })),
    ]),
  );
}
