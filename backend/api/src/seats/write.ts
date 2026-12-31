import {
  type AuditActor,
  documents,
  holdLock,
  recordAudit,
  seats,
  seatTerms,
  type Tx,
  termHolderIsMember,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  binderText,
  binderTitle,
  carriesPastLimit,
  dayBefore,
  type Locale,
  SEATS_PER_WORKSPACE,
  termEndOn,
  termsOverlap,
} from '@robis/shared';
import { and, count, eq, isNull, ne, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { endStaleProxies } from '../motions/proxy.ts';
import { startDocument } from '../routes/documents.ts';
import { type SeatRow, seatIn } from './store.ts';

/**
 * Seats' writes (O1, O2), each inside the caller's transaction with its
 * audit event. The routes check who may act; these keep the rules: names
 * unique among seats in use, one holder at a time per seat (under a lock
 * per seat), terms that only ever shorten when ended, and a binder for
 * every new seat. Starting a term writes the term and one
 * `seat.term_started` event, and touches nothing the seat owns.
 */

/** Changes to a workspace's seats, one at a time: the count, and the names. */
const seatsLock = (workspaceId: string) => `seats:${workspaceId}`;
/** Changes to one seat's terms, one at a time, so two terms cannot both pass the overlap check. */
export const termsLock = (seatId: string) => `seat-terms:${seatId}`;

const about = (workspaceId: string, seatId: string) => ({
  workspaceId,
  entityType: 'seat',
  entityId: seatId,
});

/** Refused when another seat in use here has this name, in any case. */
async function assertNameFree(tx: Tx, workspaceId: string, name: string, exceptId?: string) {
  const [taken] = await tx
    .select({ id: seats.id })
    .from(seats)
    .where(
      and(
        eq(seats.workspaceId, workspaceId),
        isNull(seats.archivedAt),
        sql`lower(${seats.name}) = lower(${name})`,
        exceptId ? ne(seats.id, exceptId) : undefined,
      ),
    );
  if (taken) throw ApiError.conflict('Another seat already has that name', 'name_taken');
}

export type SeatInput = {
  name: string;
  description?: string | null;
  duties?: string | null;
  voting?: boolean;
  termMonths?: number;
  /** The most years in a row one person may hold it; null for no limit. */
  limitYears?: number | null;
};

/**
 * Add a seat, and its binder: a text document at the workspace's top
 * level, in the maker's language, made from the binder template and owned
 * by the seat, so it is among what the seat owns. The caller tells the
 * workspace of the new document once committed.
 */
export async function createSeat(
  tx: Tx,
  actor: AuditActor & { id: string },
  {
    workspaceId,
    user,
    locale,
    input,
  }: {
    workspaceId: string;
    user: { id: string; kind: string };
    locale: Locale;
    input: SeatInput;
  },
) {
  await holdLock(tx, seatsLock(workspaceId));
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(seats)
    .where(and(eq(seats.workspaceId, workspaceId), isNull(seats.archivedAt)));
  if (n >= SEATS_PER_WORKSPACE) {
    throw ApiError.conflict(`A workspace keeps at most ${SEATS_PER_WORKSPACE} seats`, 'too_many');
  }
  await assertNameFree(tx, workspaceId, input.name);
  // Last in the list, archived seats included, so it never shares a place.
  const [{ last } = { last: -1 }] = await tx
    .select({ last: sql<number>`coalesce(max(${seats.position}), -1)::integer` })
    .from(seats)
    .where(eq(seats.workspaceId, workspaceId));
  const [seat] = await tx
    .insert(seats)
    .values({
      workspaceId,
      name: input.name,
      description: input.description ?? null,
      duties: input.duties ?? null,
      voting: input.voting ?? false,
      ...(input.termMonths ? { termMonths: input.termMonths } : {}),
      limitYears: input.limitYears ?? null,
      createdBy: actor.id,
      position: last + 1,
      // The clock, not the transaction's start, so seats a template adds in
      // one go are also told apart by when they were made.
      createdAt: sql`clock_timestamp()`,
    })
    .returning();
  const binder = await startDocument(tx, actor, {
    user,
    workspaceId,
    input: { title: binderTitle(seat!.name, locale), kind: 'text' },
    text: binderText({ name: seat!.name, workspaceId, id: seat!.id }, locale),
  });
  await tx
    .update(documents)
    .set({ ownerSeatId: seat!.id })
    .where(and(eq(documents.id, binder.id), eq(documents.workspaceId, workspaceId)));
  const [made] = await tx
    .update(seats)
    .set({ binderDocumentId: binder.id })
    .where(and(eq(seats.id, seat!.id), eq(seats.workspaceId, workspaceId)))
    .returning();
  await recordAudit(tx, actor, {
    ...about(workspaceId, seat!.id),
    eventType: 'seat.created',
    payload: {
      name: seat!.name,
      voting: seat!.voting,
      termMonths: seat!.termMonths,
      limitYears: seat!.limitYears,
      binderDocumentId: binder.id,
    },
  });
  return { seat: made!, binderId: binder.id };
}

/**
 * Change a seat's words, whether it votes, its usual term or its limit in
 * years; its terms keep their days, even any a lower limit leaves past it.
 */
export async function updateSeat(
  tx: Tx,
  actor: AuditActor,
  {
    workspaceId,
    seatId,
    input,
  }: { workspaceId: string; seatId: string; input: Partial<SeatInput> },
) {
  await holdLock(tx, seatsLock(workspaceId));
  const before = await seatIn(tx, workspaceId, seatId, { lock: true });
  if (before.archivedAt) throw ApiError.conflict('An archived seat stays as it was', 'archived');
  if (input.name !== undefined) await assertNameFree(tx, workspaceId, input.name, before.id);
  const [after] = await tx
    .update(seats)
    .set({ ...input, updatedAt: new Date() })
    .where(and(eq(seats.id, before.id), eq(seats.workspaceId, workspaceId)))
    .returning();
  await recordAudit(tx, actor, {
    ...about(workspaceId, before.id),
    eventType: 'seat.updated',
    payload: {
      name: after!.name,
      ...(after!.name !== before.name ? { from: before.name } : {}),
      // A changed limit is kept in the trail with what it was before.
      ...(after!.limitYears !== before.limitYears
        ? { limitYears: after!.limitYears, limitYearsFrom: before.limitYears }
        : {}),
      fields: Object.keys(input).sort(),
    },
  });
  // A seat that no longer votes takes its proxies at meetings ahead with it.
  if (before.voting && after!.voting === false) await endStaleProxies(tx, workspaceId);
  return after!;
}

/**
 * Whether any term of this seat covers `today` or starts after it, held by
 * someone still a member above guest: a seat its holder has left is vacant.
 */
async function heldNowOrLater(tx: Tx, workspaceId: string, seatId: string, today: string) {
  const [term] = await tx
    .select({ id: seatTerms.id })
    .from(seatTerms)
    .innerJoin(workspaceMembers, termHolderIsMember(workspaceId))
    .where(
      and(
        eq(seatTerms.workspaceId, workspaceId),
        eq(seatTerms.seatId, seatId),
        sql`${seatTerms.endsOn} >= ${today}::date`,
      ),
    )
    .limit(1);
  return Boolean(term);
}

/**
 * Archive a seat nobody holds now or later: its terms and what it owns
 * are kept, and it has no holder from here on. A seat still held is
 * refused, so a holder is never taken off without their term ending in
 * the trail first.
 */
export async function archiveSeat(
  tx: Tx,
  actor: AuditActor,
  { workspaceId, seatId, today }: { workspaceId: string; seatId: string; today: string },
) {
  await holdLock(tx, termsLock(seatId));
  const before = await seatIn(tx, workspaceId, seatId, { lock: true });
  if (before.archivedAt) return before;
  if (await heldNowOrLater(tx, workspaceId, before.id, today)) {
    throw ApiError.conflict('End the seat’s terms before archiving it', 'held');
  }
  const now = new Date();
  const [after] = await tx
    .update(seats)
    .set({ archivedAt: now, updatedAt: now })
    .where(and(eq(seats.id, before.id), eq(seats.workspaceId, workspaceId)))
    .returning();
  await recordAudit(tx, actor, {
    ...about(workspaceId, before.id),
    eventType: 'seat.archived',
    payload: { name: before.name },
  });
  return after!;
}

export type SeatMove = 'up' | 'down';

/**
 * Move a seat in use one place up or down the list, swapping places with
 * the seat in use next to it; archived seats are passed over. Refused for
 * an archived seat, and for one already first or last.
 */
export async function moveSeat(
  tx: Tx,
  actor: AuditActor,
  { workspaceId, seatId, direction }: { workspaceId: string; seatId: string; direction: SeatMove },
) {
  await holdLock(tx, seatsLock(workspaceId));
  const inUse = await tx
    .select({ id: seats.id, name: seats.name, position: seats.position })
    .from(seats)
    .where(and(eq(seats.workspaceId, workspaceId), isNull(seats.archivedAt)))
    .orderBy(seats.position, seats.createdAt, sql`lower(${seats.name})`, seats.id);
  const at = inUse.findIndex((seat) => seat.id === seatId);
  if (at === -1) throw ApiError.conflict('An archived seat has no place in the list', 'archived');
  const other = inUse[direction === 'up' ? at - 1 : at + 1];
  if (!other) throw ApiError.conflict('The seat is already at that end', 'at_end');
  // Places by the order shown, so seats that shared a place come apart.
  const order = inUse.map((seat) => seat.id);
  order[at] = other.id;
  order[direction === 'up' ? at - 1 : at + 1] = seatId;
  const now = new Date();
  for (const [place, id] of order.entries()) {
    if (inUse.find((seat) => seat.id === id)?.position === place) continue;
    await tx
      .update(seats)
      .set({ position: place, updatedAt: now })
      .where(and(eq(seats.id, id), eq(seats.workspaceId, workspaceId)));
  }
  await recordAudit(tx, actor, {
    ...about(workspaceId, seatId),
    eventType: 'seat.moved',
    payload: { name: inUse[at]!.name, direction },
  });
}

/** A holder must be a person in this workspace, a member or above: not a guest, an agent or a stranger. */
async function holderOf(tx: Tx, workspaceId: string, userId: string) {
  const [person] = await tx
    .select({ id: users.id, username: users.username, role: workspaceMembers.role })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, userId),
        eq(users.kind, 'human'),
      ),
    );
  if (!person || person.role === 'GUEST') {
    throw ApiError.badRequest('A seat is held by a member of this workspace', 'bad_holder');
  }
  return person;
}

/** Who a term's event is about, kept beside it so erasing them erases it there. */
async function personalOf(tx: Tx, userId: string | null) {
  if (!userId) return undefined;
  const [person] = await tx
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, userId));
  return person ? { subjectId: userId, fields: { username: person.username } } : undefined;
}

/** Shorten a term to end on `endsOn`, with its `seat.term_ended` event. */
async function shortenTerm(
  tx: Tx,
  actor: AuditActor,
  seat: SeatRow,
  term: { id: string; userId: string | null; endsOn: string },
  endsOn: string,
) {
  await tx
    .update(seatTerms)
    .set({ endsOn })
    .where(and(eq(seatTerms.id, term.id), eq(seatTerms.workspaceId, seat.workspaceId)));
  await recordAudit(tx, actor, {
    ...about(seat.workspaceId, seat.id),
    eventType: 'seat.term_ended',
    payload: { name: seat.name, termId: term.id, endsOn, from: term.endsOn },
    personal: await personalOf(tx, term.userId),
  });
}

/**
 * Give a seat to a member from `startsOn` to `endsOn` (a usual term on,
 * unless told). A term running on `startsOn` that began before it ends
 * the day before, recorded as its end; any other overlap is refused, so a
 * seat has one holder on any day. On a seat with a limit, a term that
 * carries the member's run in a row on to or past the day it is reached
 * is refused unless `pastLimit` says to record it anyway (a body's rules
 * may allow an exception; Robis records, it does not rule). This is the
 * one write a change of holder makes: what the seat owns is read through
 * the term, not moved.
 */
export async function startTerm(
  tx: Tx,
  actor: AuditActor & { id: string },
  asked: {
    workspaceId: string;
    seatId: string;
    userId: string;
    startsOn: string;
    endsOn?: string;
    /** Record it even where it carries their run in a row past the seat's limit. */
    pastLimit?: boolean;
  },
) {
  const { workspaceId, userId, startsOn } = asked;
  // The contract checks the two dates only when both are sent; a start left
  // to default to today can still fall after an end in the past.
  if (asked.endsOn !== undefined && asked.endsOn < startsOn) {
    throw ApiError.badRequest('A term cannot end before it starts', 'before_start');
  }
  await holdLock(tx, termsLock(asked.seatId));
  const seat = await seatIn(tx, workspaceId, asked.seatId, { lock: true });
  if (seat.archivedAt) throw ApiError.conflict('An archived seat has no holder', 'archived');
  const person = await holderOf(tx, workspaceId, userId);
  const endsOn = asked.endsOn ?? termEndOn(startsOn, seat.termMonths);
  const others = await tx
    .select({
      id: seatTerms.id,
      userId: seatTerms.userId,
      startsOn: seatTerms.startsOn,
      endsOn: seatTerms.endsOn,
    })
    .from(seatTerms)
    .where(and(eq(seatTerms.workspaceId, workspaceId), eq(seatTerms.seatId, seat.id)));
  const fresh = { startsOn, endsOn };
  const clashing = others.filter((other) => termsOverlap(other, fresh));
  // Only the term running into the new one's first day, begun before it, gives way.
  const givesWay = clashing.find((other) => other.startsOn < startsOn && other.endsOn >= startsOn);
  if (clashing.some((other) => other !== givesWay)) {
    throw ApiError.conflict('Another term of this seat falls in those days', 'overlap');
  }
  const pastLimit = carriesPastLimit(
    others
      .filter((other) => other.userId === userId)
      .map((other) => (other === givesWay ? { ...other, endsOn: dayBefore(startsOn) } : other)),
    fresh,
    seat.limitYears,
  );
  if (pastLimit && !asked.pastLimit) {
    const years = seat.limitYears === 1 ? '1 year' : `${seat.limitYears} years`;
    throw ApiError.conflict(
      `This term would carry them past the seat’s limit of ${years} in a row`,
      'past_term_limit',
    );
  }
  if (givesWay) await shortenTerm(tx, actor, seat, givesWay, dayBefore(startsOn));
  const [term] = await tx
    .insert(seatTerms)
    .values({ workspaceId, seatId: seat.id, userId, startsOn, endsOn, createdBy: actor.id })
    .returning({ id: seatTerms.id });
  await recordAudit(tx, actor, {
    ...about(workspaceId, seat.id),
    eventType: 'seat.term_started',
    // Recorded past the limit only when it was, and someone said to go ahead.
    payload: {
      name: seat.name,
      termId: term!.id,
      startsOn,
      endsOn,
      ...(pastLimit ? { pastLimit: true } : {}),
    },
    personal: { subjectId: person.id, fields: { username: person.username } },
  });
  // A new holder: proxies the last one gave for meetings ahead no longer stand.
  await endStaleProxies(tx, workspaceId);
  return term!.id;
}

/**
 * End a term on `endsOn`: never before it began, and never later than it
 * was to end (a term is lengthened by starting another).
 */
export async function endTerm(
  tx: Tx,
  actor: AuditActor,
  asked: { workspaceId: string; seatId: string; termId: string; endsOn: string },
) {
  const { workspaceId, termId, endsOn } = asked;
  await holdLock(tx, termsLock(asked.seatId));
  const seat = await seatIn(tx, workspaceId, asked.seatId, { lock: true });
  const [term] = await tx
    .select({
      id: seatTerms.id,
      userId: seatTerms.userId,
      startsOn: seatTerms.startsOn,
      endsOn: seatTerms.endsOn,
    })
    .from(seatTerms)
    .where(
      and(
        eq(seatTerms.id, termId),
        eq(seatTerms.seatId, seat.id),
        eq(seatTerms.workspaceId, workspaceId),
      ),
    );
  if (!term) throw ApiError.notFound('Term not found');
  if (endsOn < term.startsOn) {
    throw ApiError.badRequest('A term cannot end before it starts', 'before_start');
  }
  if (endsOn > term.endsOn) {
    throw ApiError.badRequest('Start a new term to hold the seat for longer', 'after_end');
  }
  if (endsOn === term.endsOn) return;
  await shortenTerm(tx, actor, seat, term, endsOn);
  // Proxies given or held through this seat for meetings past its end go.
  await endStaleProxies(tx, workspaceId);
}
