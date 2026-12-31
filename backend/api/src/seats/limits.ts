import { type Executor, seatTerms } from '@robis/database';
import { type TermDays, type TermLimit, termLimit } from '@robis/shared';
import { and, eq, inArray } from 'drizzle-orm';

/**
 * Term limits read for the API: each person's terms on a seat, so a
 * holder's run in a row (`term-limits.ts`) can be counted against the
 * seat's limit. Held to the workspace like every seats query.
 */

/** A person on a seat, as the key their terms are kept under. */
const personOn = (seatId: string, userId: string) => `${seatId}:${userId}`;

/** Each person's terms on these seats, by seat and person; only the people named. */
export async function termsByPerson(
  db: Executor,
  workspaceId: string,
  pairs: readonly { seatId: string; userId: string | null }[],
): Promise<Map<string, TermDays[]>> {
  const named = pairs.filter((pair): pair is { seatId: string; userId: string } =>
    Boolean(pair.userId),
  );
  if (named.length === 0) return new Map();
  const rows = await db
    .select({
      seatId: seatTerms.seatId,
      userId: seatTerms.userId,
      startsOn: seatTerms.startsOn,
      endsOn: seatTerms.endsOn,
    })
    .from(seatTerms)
    .where(
      and(
        eq(seatTerms.workspaceId, workspaceId),
        inArray(seatTerms.seatId, [...new Set(named.map((pair) => pair.seatId))]),
        inArray(seatTerms.userId, [...new Set(named.map((pair) => pair.userId))]),
      ),
    );
  return rows.reduce((byPerson, { seatId, userId, startsOn, endsOn }) => {
    if (!userId) return byPerson;
    const key = personOn(seatId, userId);
    return byPerson.set(key, [...(byPerson.get(key) ?? []), { startsOn, endsOn }]);
  }, new Map<string, TermDays[]>());
}

const NO_LIMIT: TermLimit = { limitReachedOn: null, pastLimit: false };

/**
 * Where a term of `seat` stands against its limit, from its holder's terms
 * there; none for a seat without a limit or a holder whose account has gone.
 */
export function limitOfTerm(
  byPerson: ReadonlyMap<string, readonly TermDays[]>,
  seat: { id: string; limitYears: number | null },
  term: TermDays & { userId: string | null },
): TermLimit {
  if (seat.limitYears === null || !term.userId) return NO_LIMIT;
  return termLimit(byPerson.get(personOn(seat.id, term.userId)) ?? [], term, seat.limitYears);
}
