import type { AuthenticatedUser } from '@robis/auth';
import {
  type Executor,
  orgDates,
  seatHolders,
  seats,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  isUuid,
  nextOrgDate,
  ORG_DATES_ON_A_DAY_MAX,
  ORG_DATES_PER_WORKSPACE,
  orgDateLanding,
  orgDatesBetween,
  ruleOfRow,
  seatsAvailable,
} from '@robis/shared';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { seatsOfferedIn } from '../organization/store.ts';

/**
 * The organization calendar read for the API (O7). Every query is held to
 * the workspace, or for one person's day to the workspaces they are still
 * in. Where a date falls is worked out from its rule on reading
 * (`org-dates.ts` in the contracts), and who a seat's date is for from the
 * seat's term covering that date (`seatHolders`), so a new term moves it
 * without any change to the date.
 */

export type OrgDateRow = typeof orgDates.$inferSelect;

/** This workspace's date, or a 404 for any other; locked for a change when asked. */
export async function orgDateIn(
  db: Executor,
  workspaceId: string,
  dateId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<OrgDateRow> {
  if (!isUuid(dateId)) throw ApiError.notFound('Date not found');
  const query = db
    .select()
    .from(orgDates)
    .where(and(eq(orgDates.id, dateId), eq(orgDates.workspaceId, workspaceId)));
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw ApiError.notFound('Date not found');
  return row;
}

type SeatOf = { id: string; name: string; archived: boolean };

/**
 * Who holds each seat on each day asked about, by `seatId|day`: one read
 * per day, each held to the workspace.
 */
async function holdersOn(
  db: Executor,
  workspaceId: string,
  wanted: readonly { seatId: string; day: string }[],
) {
  const byDay = new Map<string, Set<string>>();
  for (const { seatId, day } of wanted) {
    byDay.set(day, (byDay.get(day) ?? new Set()).add(seatId));
  }
  const found = new Map<string, { userId: string | null; name: string | null }>();
  await Promise.all(
    [...byDay].map(async ([day, seatIds]) => {
      const holders = await seatHolders(db, workspaceId, day, [...seatIds]);
      for (const [seatId, holder] of holders) {
        found.set(`${seatId}|${day}`, { userId: holder.userId, name: holder.name });
      }
    }),
  );
  return found;
}

/** The seats dates name, by id, held to the workspace. */
async function seatsOf(db: Executor, workspaceId: string, seatIds: readonly string[]) {
  if (seatIds.length === 0) return new Map<string, SeatOf>();
  const rows = await db
    .select({ id: seats.id, name: seats.name, archivedAt: seats.archivedAt })
    .from(seats)
    .where(and(eq(seats.workspaceId, workspaceId), inArray(seats.id, [...new Set(seatIds)])));
  return new Map(
    rows.map((row) => [row.id, { id: row.id, name: row.name, archived: row.archivedAt !== null }]),
  );
}

/**
 * The workspace's dates as the API shows them: each with its next day on
 * or after `today` and, for a seat's date, who holds the seat that day.
 * Those in use soonest first, then the archived, newest archived first.
 * Only the dates named, when `dateIds` is given.
 */
export async function orgDateList(
  db: Executor,
  workspaceId: string,
  today: string,
  dateIds?: readonly string[],
) {
  const rows = await db
    .select()
    .from(orgDates)
    .where(
      and(
        eq(orgDates.workspaceId, workspaceId),
        dateIds ? inArray(orgDates.id, [...dateIds]) : undefined,
      ),
    )
    .orderBy(sql`${orgDates.archivedAt} is not null`, desc(orgDates.archivedAt), asc(orgDates.id))
    .limit(ORG_DATES_PER_WORKSPACE * 2);
  const nextOf = new Map(
    rows
      .filter((row) => row.archivedAt === null)
      .map((row) => [row.id, nextOrgDate(ruleOfRow(row), today)]),
  );
  const seatIds = rows.flatMap((row) => (row.seatId ? [row.seatId] : []));
  const [seatById, holders] = await Promise.all([
    seatsOf(db, workspaceId, seatIds),
    holdersOn(
      db,
      workspaceId,
      rows.flatMap((row) => {
        const on = nextOf.get(row.id);
        return row.seatId && on ? [{ seatId: row.seatId, day: on }] : [];
      }),
    ),
  ]);
  const views = rows.map((row) => {
    const on = nextOf.get(row.id);
    return {
      id: row.id,
      name: row.name,
      rule: ruleOfRow(row),
      leadDays: row.leadDays,
      notes: row.notes,
      seat: row.seatId ? (seatById.get(row.seatId) ?? null) : null,
      next: on
        ? { on, holder: row.seatId ? (holders.get(`${row.seatId}|${on}`) ?? null) : null }
        : null,
      archivedAt: row.archivedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  });
  // In use soonest first, by name on the same day; the archived keep their order.
  const inUse = views.filter((view) => view.next).sort(soonestFirst);
  return [...inUse, ...views.filter((view) => !view.next)];
}

const soonestFirst = (
  a: { name: string; next: { on: string } | null },
  b: { name: string; next: { on: string } | null },
) => (a.next?.on ?? '').localeCompare(b.next?.on ?? '') || a.name.localeCompare(b.name);

/** One date as the API shows it. */
export async function oneOrgDate(db: Executor, workspaceId: string, dateId: string, today: string) {
  const [view] = await orgDateList(db, workspaceId, today, [dateId]);
  if (!view) throw ApiError.notFound('Date not found');
  return view;
}

/** The dates in use in the workspaces named, each held to its own workspace. */
async function datesInUse(db: Executor, workspaceIds: readonly string[]) {
  if (workspaceIds.length === 0) return [];
  return db
    .select()
    .from(orgDates)
    .where(and(inArray(orgDates.workspaceId, [...workspaceIds]), isNull(orgDates.archivedAt)))
    .orderBy(asc(orgDates.workspaceId), asc(orgDates.id))
    .limit(ORG_DATES_PER_WORKSPACE * workspaceIds.length);
}

/**
 * The dates on one person's day `day`, across every workspace they are
 * still in (and none that requires two-factor until they have it): a
 * seat's date when they hold the seat on the date itself, an everyone's
 * date always, each from its heads up to the day. Soonest first.
 */
export async function myOrgDates(
  db: Executor,
  user: Pick<AuthenticatedUser, 'id' | 'hasTwoFactor'>,
  day: string,
) {
  const places = (
    await db
      .select({
        id: workspaces.id,
        name: workspaces.name,
        organizationMode: workspaces.organizationMode,
      })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(
        and(
          eq(workspaceMembers.userId, user.id),
          user.hasTwoFactor ? undefined : eq(workspaces.requireTwoFactor, false),
        ),
      )
  ).filter((place) => seatsAvailable(place));
  const nameOf = new Map(places.map((place) => [place.id, place.name]));
  const landing = (await datesInUse(db, [...nameOf.keys()])).flatMap((row) => {
    const lands = orgDateLanding({ rule: ruleOfRow(row), leadDays: row.leadDays }, day);
    return lands ? [{ row, ...lands }] : [];
  });

  const mine = await Promise.all(
    [...nameOf.keys()].map(async (workspaceId) => {
      const here = landing.filter((date) => date.row.workspaceId === workspaceId);
      const seatDates = here.flatMap(({ row, on }) =>
        row.seatId ? [{ seatId: row.seatId, day: on }] : [],
      );
      const [holders, seatById] = await Promise.all([
        holdersOn(db, workspaceId, seatDates),
        seatsOf(
          db,
          workspaceId,
          seatDates.map((date) => date.seatId),
        ),
      ]);
      return here.flatMap(({ row, on, daysAway }) => {
        const seat = row.seatId ? seatById.get(row.seatId) : undefined;
        if (row.seatId && holders.get(`${row.seatId}|${on}`)?.userId !== user.id) return [];
        return [
          {
            id: row.id,
            name: row.name,
            notes: row.notes,
            on,
            daysAway,
            workspaceId,
            workspaceName: nameOf.get(workspaceId) ?? '',
            seatName: seat?.name ?? null,
          },
        ];
      });
    }),
  );
  return mine
    .flat()
    .sort((a, b) => a.daysAway - b.daysAway || a.name.localeCompare(b.name))
    .slice(0, ORG_DATES_ON_A_DAY_MAX);
}

/**
 * The workspace's dates falling from `firstDay` to `lastDay`, for the
 * week on the calendar: each on its day, with its seat and who holds it
 * then. Nothing where seats are not offered.
 */
export async function orgDatesInWindow(
  db: Executor,
  workspaceId: string,
  firstDay: string,
  lastDay: string,
) {
  if (!(await seatsOfferedIn(db, workspaceId))) return [];
  const falling = (await datesInUse(db, [workspaceId])).flatMap((row) =>
    orgDatesBetween(ruleOfRow(row), firstDay, lastDay).map((on) => ({ row, on })),
  );
  const seatDates = falling.flatMap(({ row, on }) =>
    row.seatId ? [{ seatId: row.seatId, day: on }] : [],
  );
  const [holders, seatById] = await Promise.all([
    holdersOn(db, workspaceId, seatDates),
    seatsOf(
      db,
      workspaceId,
      seatDates.map((date) => date.seatId),
    ),
  ]);
  return falling
    .map(({ row, on }) => ({
      id: row.id,
      name: row.name,
      on,
      seatName: row.seatId ? (seatById.get(row.seatId)?.name ?? null) : null,
      holderName: row.seatId ? (holders.get(`${row.seatId}|${on}`)?.name ?? null) : null,
    }))
    .sort((a, b) => a.on.localeCompare(b.on) || a.name.localeCompare(b.name));
}
