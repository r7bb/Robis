import {
  decisions,
  documents,
  documentVisibleTo,
  type Executor,
  issues,
  projectRowVisibleTo,
  projects,
  type SeatHolder,
  seatHolders,
  seats,
  seatTerms,
  termHolderIsMember,
  users,
  workspaceMembers,
} from '@robis/database';
import { decisionKey, isUuid, SEAT_PAGE_ITEMS_MAX } from '@robis/shared';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { decisionVisibleTo } from '../decisions/store.ts';
import { ApiError } from '../errors.ts';
import { limitOfTerm, termsByPerson } from './limits.ts';

/**
 * Seats read for the API (O1): one seat or all, with today's holder, a
 * seat's terms, and what it owns as far as the reader may read it. Every
 * query is held to the workspace; what a seat owns on a private board is
 * left out for anyone not on it (`board-access.ts`), as everywhere else.
 */

export type SeatRow = typeof seats.$inferSelect;

/** This workspace's seat, or a 404 for any other; locked for a change when asked. */
export async function seatIn(
  db: Executor,
  workspaceId: string,
  seatId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<SeatRow> {
  if (!isUuid(seatId)) throw ApiError.notFound('Seat not found');
  const query = db
    .select()
    .from(seats)
    .where(and(eq(seats.id, seatId), eq(seats.workspaceId, workspaceId)));
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw ApiError.notFound('Seat not found');
  return row;
}

type ByPerson = Awaited<ReturnType<typeof termsByPerson>>;

/**
 * A seat as the API shows it, with today's holder if it has one and, on a
 * seat with a limit, the day their run in a row reaches it.
 */
function seatView(row: SeatRow, holder: SeatHolder | undefined, byPerson: ByPerson) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    duties: row.duties,
    voting: row.voting,
    termMonths: row.termMonths,
    limitYears: row.limitYears,
    position: row.position,
    binderDocumentId: row.binderDocumentId,
    holder: holder ? { ...holder, ...limitOfTerm(byPerson, row, holder) } : null,
    archivedAt: row.archivedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** The terms, by person, that the holders of seats with a limit need counted. */
function holdersTerms(
  db: Executor,
  workspaceId: string,
  rows: readonly SeatRow[],
  holders: ReadonlyMap<string, SeatHolder>,
) {
  return termsByPerson(
    db,
    workspaceId,
    rows
      .filter((row) => row.limitYears !== null)
      .map((row) => ({ seatId: row.id, userId: holders.get(row.id)?.userId ?? null })),
  );
}

/** One seat as the API shows it, with its holder on `today`. */
export async function oneSeat(db: Executor, workspaceId: string, seatId: string, today: string) {
  const row = await seatIn(db, workspaceId, seatId);
  const holders = await seatHolders(db, workspaceId, today, [row.id]);
  const byPerson = await holdersTerms(db, workspaceId, [row], holders);
  return seatView(row, holders.get(row.id), byPerson);
}

/**
 * The workspace's seats: those in use in their place in the list (the
 * order they were added, so a template's come President first, unless an
 * admin moved one); then the archived, newest archived first.
 */
export async function seatList(db: Executor, workspaceId: string, today: string) {
  const [rows, holders] = await Promise.all([
    db
      .select()
      .from(seats)
      .where(eq(seats.workspaceId, workspaceId))
      .orderBy(
        sql`${seats.archivedAt} is not null`,
        desc(seats.archivedAt),
        asc(seats.position),
        asc(seats.createdAt),
        asc(sql`lower(${seats.name})`),
        asc(seats.id),
      ),
    seatHolders(db, workspaceId, today),
  ]);
  const byPerson = await holdersTerms(db, workspaceId, rows, holders);
  return rows.map((row) => seatView(row, holders.get(row.id), byPerson));
}

type TermState = 'past' | 'current' | 'upcoming';

/**
 * Where a term stands on `today`. One whose person is no longer a member
 * above guest is past, whatever its dates: they are a former holder.
 */
function termState(
  term: { startsOn: string; endsOn: string; member: boolean },
  today: string,
): TermState {
  if (!term.member || term.endsOn < today) return 'past';
  return term.startsOn > today ? 'upcoming' : 'current';
}

/** A seat as its terms are read against its limit. */
type LimitedSeat = { id: string; limitYears: number | null };

const termColumns = {
  id: seatTerms.id,
  userId: seatTerms.userId,
  name: users.name,
  startsOn: seatTerms.startsOn,
  endsOn: seatTerms.endsOn,
  member: sql<boolean>`${workspaceMembers.userId} is not null`,
};

type TermRead = {
  id: string;
  userId: string | null;
  name: string | null;
  startsOn: string;
  endsOn: string;
  member: boolean;
};

/**
 * Terms as the API shows them: where each stands on `today` and, for one
 * held now or still to come on a seat with a limit, the day its holder's
 * run in a row reaches the limit and whether the term runs past it.
 */
async function termViews(
  db: Executor,
  workspaceId: string,
  seat: LimitedSeat,
  rows: readonly TermRead[],
  today: string,
) {
  const states = rows.map(({ member, ...row }) => termState({ ...row, member }, today));
  const counted = rows.filter((_, at) => states[at] !== 'past');
  // Nothing to count on a seat without a limit: no people asked, no query.
  const byPerson = await termsByPerson(
    db,
    workspaceId,
    seat.limitYears === null ? [] : counted.map((row) => ({ seatId: seat.id, userId: row.userId })),
  );
  return rows.map(({ member: _, ...row }, at) => {
    const state = states[at] ?? 'past';
    const limit =
      state === 'past'
        ? { limitReachedOn: null, pastLimit: false }
        : limitOfTerm(byPerson, seat, row);
    return { ...row, state, ...limit };
  });
}

/** A seat's terms, latest first, each with its holder's name and where it stands on `today`. */
export async function termsOf(db: Executor, workspaceId: string, seat: LimitedSeat, today: string) {
  const rows = await db
    .select(termColumns)
    .from(seatTerms)
    .leftJoin(users, eq(users.id, seatTerms.userId))
    .leftJoin(workspaceMembers, termHolderIsMember(workspaceId))
    .where(and(eq(seatTerms.workspaceId, workspaceId), eq(seatTerms.seatId, seat.id)))
    .orderBy(desc(seatTerms.startsOn), desc(seatTerms.id))
    .limit(SEAT_PAGE_ITEMS_MAX);
  return termViews(db, workspaceId, seat, rows, today);
}

/** One term of a seat, as the API shows it. */
export async function oneTerm(
  db: Executor,
  workspaceId: string,
  seat: LimitedSeat,
  termId: string,
  today: string,
) {
  const [row] = await db
    .select(termColumns)
    .from(seatTerms)
    .leftJoin(users, eq(users.id, seatTerms.userId))
    .leftJoin(workspaceMembers, termHolderIsMember(workspaceId))
    .where(
      and(
        eq(seatTerms.id, termId),
        eq(seatTerms.seatId, seat.id),
        eq(seatTerms.workspaceId, workspaceId),
      ),
    );
  if (!row) throw ApiError.notFound('Term not found');
  const [term] = await termViews(db, workspaceId, seat, [row], today);
  return term!;
}

/**
 * What a seat owns that `viewerId` may read: issues on boards they may
 * read, decisions as `decisionVisibleTo` allows, and documents as
 * `documentVisibleTo` allows (never someone else's draft), newest first.
 */
export async function ownedBy(db: Executor, workspaceId: string, seatId: string, viewerId: string) {
  const [issueRows, decisionRows, documentRows] = await Promise.all([
    db
      .select({
        id: issues.id,
        number: issues.number,
        boardKey: projects.key,
        title: issues.title,
        status: issues.status,
      })
      .from(issues)
      .innerJoin(projects, eq(projects.id, issues.projectId))
      .where(
        and(
          eq(issues.workspaceId, workspaceId),
          eq(issues.ownerSeatId, seatId),
          isNull(issues.triageEnteredAt),
          projectRowVisibleTo(viewerId),
        ),
      )
      .orderBy(desc(issues.createdAt), desc(issues.id))
      .limit(SEAT_PAGE_ITEMS_MAX),
    db
      .select({
        id: decisions.id,
        number: decisions.number,
        title: decisions.title,
        status: decisions.status,
      })
      .from(decisions)
      .where(
        and(
          eq(decisions.workspaceId, workspaceId),
          eq(decisions.ownerSeatId, seatId),
          decisionVisibleTo(viewerId),
        ),
      )
      .orderBy(desc(decisions.createdAt), desc(decisions.id))
      .limit(SEAT_PAGE_ITEMS_MAX),
    db
      .select({ id: documents.id, title: documents.title })
      .from(documents)
      .where(
        and(
          eq(documents.workspaceId, workspaceId),
          eq(documents.ownerSeatId, seatId),
          documentVisibleTo(viewerId),
        ),
      )
      .orderBy(desc(documents.createdAt), desc(documents.id))
      .limit(SEAT_PAGE_ITEMS_MAX),
  ]);
  return {
    issues: issueRows.map(({ number, boardKey, ...row }) => ({
      ...row,
      key: `${boardKey}-${number}`,
    })),
    decisions: decisionRows.map(({ number, ...row }) => ({ ...row, key: decisionKey(number) })),
    documents: documentRows,
  };
}

/** A seat's binder, when the reader may open it: its id and title. */
export async function binderOf(
  db: Executor,
  workspaceId: string,
  documentId: string | null,
  viewerId: string,
) {
  if (!documentId) return null;
  const [row] = await db
    .select({ id: documents.id, title: documents.title })
    .from(documents)
    .where(
      and(
        eq(documents.id, documentId),
        eq(documents.workspaceId, workspaceId),
        documentVisibleTo(viewerId),
      ),
    );
  return row ?? null;
}
