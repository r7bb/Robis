import { type Executor, serviceHours, users, workspaceMembers } from '@robis/database';
import { hoursOfQuarters, isUuid, SERVICE_ENTRIES_MAX, SERVICE_ROSTER_MAX } from '@robis/shared';
import { and, asc, desc, eq, gte, inArray, lte, type SQL, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { onRoster } from '../organization/roster.ts';
import { namesOf } from '../reimbursements/store.ts';
import { goalOf } from './goal.ts';

/**
 * The service hours record read for the API (organization mode): across a
 * range of days, the reader's own entries and sums, and for an owner or
 * admin everyone's approved hours, every entry still waiting and the
 * entries decided in the range, and the workspace's service hours goal,
 * which every reader reads. Only approved hours count. A day is in
 * the range when it falls on one of its days, both ends included. Every
 * query is held to the workspace.
 */

export type EntryRow = typeof serviceHours.$inferSelect;

/** Who is reading, and whether they keep the record (an owner or admin). */
export type HoursReader = { userId: string; mayKeep: boolean };

/** This workspace's entry, or a 404; locked for a change when asked. */
export async function entryIn(
  db: Executor,
  workspaceId: string,
  entryId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<EntryRow> {
  if (!isUuid(entryId)) throw ApiError.notFound('Entry not found');
  const query = db
    .select()
    .from(serviceHours)
    .where(and(eq(serviceHours.id, entryId), eq(serviceHours.workspaceId, workspaceId)));
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw ApiError.notFound('Entry not found');
  return row;
}

type Joined = EntryRow & { memberName: string; memberUsername: string };

/** Entries with their member's name, matching `where`, in `order`, at most SERVICE_ENTRIES_MAX. */
async function entriesWhere(db: Executor, where: SQL | undefined, order: SQL[]): Promise<Joined[]> {
  const rows = await db
    .select({ entry: serviceHours, memberName: users.name, memberUsername: users.username })
    .from(serviceHours)
    .innerJoin(users, eq(users.id, serviceHours.memberId))
    .where(where)
    .orderBy(...order)
    .limit(SERVICE_ENTRIES_MAX);
  return rows.map((row) => ({
    ...row.entry,
    memberName: row.memberName,
    memberUsername: row.memberUsername,
  }));
}

/** An entry as the API shows it, the decider by name. */
function entryView(row: Joined, names: Map<string, string>) {
  return {
    id: row.id,
    member: { id: row.memberId, name: row.memberName, username: row.memberUsername },
    servedOn: row.servedOn,
    hours: hoursOfQuarters(row.quarters),
    what: row.what,
    note: row.note,
    status: row.status,
    loggedAt: row.loggedAt,
    decidedBy: row.decidedBy ? { id: row.decidedBy, name: names.get(row.decidedBy) ?? null } : null,
    decidedAt: row.decidedAt,
    declineReason: row.declineReason,
    loggedByKeeper: row.status === 'approved' && row.decidedBy === row.memberId,
  };
}

export type EntryView = ReturnType<typeof entryView>;

/** Each list of entries as the API shows them, deciders' names read once. */
async function viewsOf(db: Executor, lists: readonly Joined[][]): Promise<EntryView[][]> {
  const names = await namesOf(
    db,
    lists.flat().map((row) => row.decidedBy),
  );
  return lists.map((list) => list.map((row) => entryView(row, names)));
}

/** One entry as the API shows it. */
export async function oneEntry(db: Executor, workspaceId: string, entryId: string) {
  const [row] = await entriesWhere(
    db,
    and(eq(serviceHours.workspaceId, workspaceId), eq(serviceHours.id, entryId)),
    [],
  );
  if (!row) throw ApiError.notFound('Entry not found');
  const names = await namesOf(db, [row.decidedBy]);
  return entryView(row, names);
}

const inRange = (range: { from: string; to: string }) =>
  and(gte(serviceHours.servedOn, range.from), lte(serviceHours.servedOn, range.to));

const newestFirst = [
  desc(serviceHours.servedOn),
  desc(serviceHours.loggedAt),
  desc(serviceHours.id),
];

/**
 * Everyone on the roster today, most approved hours in the range first,
 * then by name, each with those hours.
 */
async function approvedTotals(
  db: Executor,
  workspaceId: string,
  range: { from: string; to: string },
) {
  const quarters = sql<number>`coalesce(sum(${serviceHours.quarters}), 0)::int`;
  const rows = await db
    .select({ id: users.id, name: users.name, username: users.username, quarters })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .leftJoin(
      serviceHours,
      and(
        eq(serviceHours.workspaceId, workspaceMembers.workspaceId),
        eq(serviceHours.memberId, workspaceMembers.userId),
        eq(serviceHours.status, 'approved'),
        inRange(range),
      ),
    )
    .where(onRoster(workspaceId))
    .groupBy(users.id, users.name, users.username)
    .orderBy(desc(quarters), asc(sql`lower(${users.name})`), asc(users.id))
    .limit(SERVICE_ROSTER_MAX);
  return rows.map(({ quarters: sum, ...person }) => ({
    ...person,
    approvedHours: hoursOfQuarters(sum),
  }));
}

/** Hours of the entries with this status, summed exactly in quarters. */
function hoursWith(entries: readonly Joined[], status: EntryRow['status']): number {
  const quarters = entries
    .filter((entry) => entry.status === status)
    .reduce((sum, entry) => sum + entry.quarters, 0);
  return hoursOfQuarters(quarters);
}

/**
 * The record for a range: the reader's own entries and sums, and for a
 * keeper everyone's approved hours, every waiting entry (whatever its day,
 * so none is forgotten outside the range) and the entries decided in it.
 */
export async function serviceRecord(
  db: Executor,
  workspaceId: string,
  reader: HoursReader,
  range: { from: string; to: string },
) {
  const here = eq(serviceHours.workspaceId, workspaceId);
  const [own, people, pending, decided, goal] = await Promise.all([
    entriesWhere(
      db,
      and(here, eq(serviceHours.memberId, reader.userId), inRange(range)),
      newestFirst,
    ),
    reader.mayKeep ? approvedTotals(db, workspaceId, range) : [],
    reader.mayKeep
      ? entriesWhere(db, and(here, eq(serviceHours.status, 'pending')), [
          asc(serviceHours.servedOn),
          asc(serviceHours.loggedAt),
          asc(serviceHours.id),
        ])
      : [],
    reader.mayKeep
      ? entriesWhere(
          db,
          and(here, inArray(serviceHours.status, ['approved', 'declined']), inRange(range)),
          newestFirst,
        )
      : [],
    goalOf(db, workspaceId),
  ]);
  const [mine, waiting, done] = await viewsOf(db, [own, pending, decided]);
  return {
    mayKeep: reader.mayKeep,
    mine: {
      approvedHours: hoursWith(own, 'approved'),
      pendingHours: hoursWith(own, 'pending'),
      entries: mine!,
    },
    people,
    pending: waiting!,
    decided: done!,
    goal,
  };
}
