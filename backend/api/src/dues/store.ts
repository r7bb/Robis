import {
  duesMarks,
  duesPeriods,
  type Executor,
  seatHolders,
  users,
  workspaceMembers,
} from '@robis/database';
import { can, DUES_ROSTER_MAX, isUuid, ROLES } from '@robis/shared';
import { and, asc, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { chainOf, namesOf } from '../reimbursements/store.ts';

/**
 * The dues record read for the API (organization mode): who keeps it, the
 * periods with each reader's own mark, and a period's roster. The roster
 * is the workspace's members today who may file reimbursements (members
 * and up, people only): a guest or an agent is never on it, someone who
 * joins later is on it unmarked, and someone who left is not listed (their
 * marks go with them, `forgetDuesMarks`). Every query is held to the
 * workspace.
 */

export type PeriodRow = typeof duesPeriods.$inferSelect;
type MarkRow = typeof duesMarks.$inferSelect;

/** Who is reading: their id, and whether they manage the workspace's money (an owner or admin). */
export type DuesReader = { userId: string; isAdmin: boolean };

/** Archived periods a list shows at most, after those in use. */
const PERIODS_LISTED_MAX = 200;

/** The roles on a roster: those who may file reimbursements, members and up. */
const ROSTER_ROLES = ROLES.filter((role) => can(role, 'reimbursement:file'));

/** Whether a member row, joined to its user, is on the roster of `workspaceId`. */
const onRoster = (workspaceId: string) =>
  and(
    eq(workspaceMembers.workspaceId, workspaceId),
    inArray(workspaceMembers.role, ROSTER_ROLES),
    eq(users.kind, 'human'),
  );

/** The paying seat (the first approving seat for reimbursements), or null where none is set. */
async function payingSeatOf(db: Executor, workspaceId: string) {
  const { chain } = await chainOf(db, workspaceId);
  return chain[0] ?? null;
}

/**
 * Whether `reader` keeps the dues record: an owner or admin, or whoever
 * holds the paying seat today. With the paying seat, for the page to name.
 */
export async function keeperOf(
  db: Executor,
  workspaceId: string,
  reader: DuesReader,
  today: string,
) {
  const seat = await payingSeatOf(db, workspaceId);
  const payingSeat = seat ? { name: seat.name } : null;
  if (reader.isAdmin) return { mayKeep: true, payingSeat };
  if (!seat) return { mayKeep: false, payingSeat };
  const holders = await seatHolders(db, workspaceId, today, [seat.id]);
  return { mayKeep: holders.get(seat.id)?.userId === reader.userId, payingSeat };
}

/**
 * For a seat's handover checklist: the dues periods in use by name, oldest
 * first, when `seatId` is the paying seat; none for any other seat. Names
 * only, as every member already reads them.
 */
export async function duesToHandOn(
  db: Executor,
  workspaceId: string,
  seatId: string,
): Promise<string[]> {
  if ((await payingSeatOf(db, workspaceId))?.id !== seatId) return [];
  const rows = await db
    .select({ name: duesPeriods.name })
    .from(duesPeriods)
    .where(and(eq(duesPeriods.workspaceId, workspaceId), isNull(duesPeriods.archivedAt)))
    .orderBy(asc(duesPeriods.createdAt), asc(duesPeriods.id));
  return rows.map((row) => row.name);
}

/** This workspace's period, or a 404; locked for a change when asked. */
export async function periodIn(
  db: Executor,
  workspaceId: string,
  periodId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<PeriodRow> {
  if (!isUuid(periodId)) throw ApiError.notFound('Dues period not found');
  const query = db
    .select()
    .from(duesPeriods)
    .where(and(eq(duesPeriods.id, periodId), eq(duesPeriods.workspaceId, workspaceId)));
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw ApiError.notFound('Dues period not found');
  return row;
}

/** Someone on the roster today, by id, with their username for the record; or a 404. */
export async function rosterMember(db: Executor, workspaceId: string, memberId: string) {
  if (!isUuid(memberId)) throw ApiError.notFound('Member not found');
  const [row] = await db
    .select({ id: users.id, name: users.name, username: users.username })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(onRoster(workspaceId), eq(workspaceMembers.userId, memberId)));
  if (!row) throw ApiError.notFound('Member not found');
  return row;
}

type Counts = { paid: number; waived: number; unmarked: number };

/** How each period's roster stands today: paid, waived, and not marked yet. */
async function countsOf(db: Executor, workspaceId: string, periodIds: readonly string[]) {
  if (periodIds.length === 0) return new Map<string, Counts>();
  const [[size], marks] = await Promise.all([
    db
      .select({ n: count() })
      .from(workspaceMembers)
      .innerJoin(users, eq(users.id, workspaceMembers.userId))
      .where(onRoster(workspaceId)),
    db
      .select({ periodId: duesMarks.periodId, status: duesMarks.status, n: count() })
      .from(duesMarks)
      .innerJoin(
        workspaceMembers,
        and(
          eq(workspaceMembers.workspaceId, duesMarks.workspaceId),
          eq(workspaceMembers.userId, duesMarks.memberId),
        ),
      )
      .innerJoin(users, eq(users.id, duesMarks.memberId))
      .where(
        and(
          eq(duesMarks.workspaceId, workspaceId),
          inArray(duesMarks.periodId, [...periodIds]),
          onRoster(workspaceId),
        ),
      )
      .groupBy(duesMarks.periodId, duesMarks.status),
  ]);
  const everyone = size?.n ?? 0;
  return new Map(
    periodIds.map((id) => {
      const of = (status: MarkRow['status']) =>
        marks.find((row) => row.periodId === id && row.status === status)?.n ?? 0;
      const paid = of('paid');
      const waived = of('waived');
      return [id, { paid, waived, unmarked: Math.max(0, everyone - paid - waived) }];
    }),
  );
}

/** The reader's own marks here, by period. */
async function ownMarks(db: Executor, workspaceId: string, userId: string) {
  const rows = await db
    .select()
    .from(duesMarks)
    .where(and(eq(duesMarks.workspaceId, workspaceId), eq(duesMarks.memberId, userId)));
  return new Map(rows.map((row) => [row.periodId, row]));
}

/** A period as the API shows it: with the reader's own mark, and counts for a keeper. */
function periodView(row: PeriodRow, mine: MarkRow | undefined, counts: Counts | null) {
  return {
    id: row.id,
    name: row.name,
    amountMinor: row.amountMinor,
    currency: row.currency,
    dueOn: row.dueOn,
    archivedAt: row.archivedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    mine: mine ? { status: mine.status, note: mine.note, markedAt: mine.markedAt } : null,
    counts,
  };
}

/**
 * For the welcome brief: the periods in use, newest first, each with the
 * reader's own mark only (no note, no counts), and the paying seat to ask.
 */
export async function duesForBrief(db: Executor, workspaceId: string, userId: string) {
  const [seat, rows, mine] = await Promise.all([
    payingSeatOf(db, workspaceId),
    db
      .select()
      .from(duesPeriods)
      .where(and(eq(duesPeriods.workspaceId, workspaceId), isNull(duesPeriods.archivedAt)))
      .orderBy(desc(duesPeriods.createdAt), desc(duesPeriods.id)),
    ownMarks(db, workspaceId, userId),
  ]);
  return {
    payingSeat: seat?.name ?? null,
    periods: rows.map((row) => {
      const mark = mine.get(row.id);
      return {
        id: row.id,
        name: row.name,
        amountMinor: row.amountMinor,
        currency: row.currency,
        dueOn: row.dueOn,
        mine: mark ? { status: mark.status, markedAt: mark.markedAt } : null,
      };
    }),
  };
}

/** One period, as the reader sees it. */
export async function onePeriod(
  db: Executor,
  workspaceId: string,
  row: PeriodRow,
  asked: { userId: string; mayKeep: boolean },
) {
  const [mine, counts] = await Promise.all([
    ownMarks(db, workspaceId, asked.userId),
    asked.mayKeep ? countsOf(db, workspaceId, [row.id]) : null,
  ]);
  return periodView(row, mine.get(row.id), counts?.get(row.id) ?? null);
}

/** The periods, those in use first and newest first, each as the reader sees it. */
export async function periodList(
  db: Executor,
  workspaceId: string,
  asked: { userId: string; mayKeep: boolean },
) {
  const rows = await db
    .select()
    .from(duesPeriods)
    .where(eq(duesPeriods.workspaceId, workspaceId))
    .orderBy(
      asc(sql`${duesPeriods.archivedAt} is not null`),
      desc(duesPeriods.createdAt),
      desc(duesPeriods.id),
    )
    .limit(PERIODS_LISTED_MAX);
  const [mine, counts] = await Promise.all([
    ownMarks(db, workspaceId, asked.userId),
    asked.mayKeep
      ? countsOf(
          db,
          workspaceId,
          rows.map((row) => row.id),
        )
      : null,
  ]);
  return rows.map((row) => periodView(row, mine.get(row.id), counts?.get(row.id) ?? null));
}

type LineFacts = {
  id: string;
  name: string;
  username: string;
  mark: Pick<MarkRow, 'status' | 'note' | 'markedBy' | 'markedAt'> | null;
};

/** One roster line as the API shows it, the marker by name. */
function lineView(facts: LineFacts, names: Map<string, string>) {
  const { mark } = facts;
  return {
    member: { id: facts.id, name: facts.name, username: facts.username },
    mark: mark
      ? {
          status: mark.status,
          note: mark.note,
          markedBy: mark.markedBy
            ? { id: mark.markedBy, name: names.get(mark.markedBy) ?? null }
            : null,
          markedAt: mark.markedAt,
        }
      : null,
  };
}

/**
 * A period's roster today, by name, each with their mark if any; or, given
 * a member, their line alone.
 */
export async function rosterOf(
  db: Executor,
  workspaceId: string,
  periodId: string,
  memberId?: string,
) {
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      username: users.username,
      status: duesMarks.status,
      note: duesMarks.note,
      markedBy: duesMarks.markedBy,
      markedAt: duesMarks.markedAt,
    })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .leftJoin(
      duesMarks,
      and(
        eq(duesMarks.workspaceId, workspaceMembers.workspaceId),
        eq(duesMarks.periodId, periodId),
        eq(duesMarks.memberId, workspaceMembers.userId),
      ),
    )
    .where(and(onRoster(workspaceId), memberId ? eq(workspaceMembers.userId, memberId) : undefined))
    .orderBy(asc(sql`lower(${users.name})`), asc(users.id))
    .limit(DUES_ROSTER_MAX);
  const names = await namesOf(
    db,
    rows.map((row) => row.markedBy),
  );
  return rows.map((row) =>
    lineView(
      {
        ...row,
        mark:
          row.status && row.markedAt
            ? {
                status: row.status,
                note: row.note,
                markedBy: row.markedBy,
                markedAt: row.markedAt,
              }
            : null,
      },
      names,
    ),
  );
}
