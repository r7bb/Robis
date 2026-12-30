import { type Executor, signupEntries, signupSheets, signupShifts, users } from '@robis/database';
import {
  hoursOfQuarters,
  isUuid,
  SIGNUP_RECENT_DAYS,
  SIGNUP_SHEETS_MAX,
  timeOfMinutes,
} from '@robis/shared';
import { and, asc, between, eq, gte, inArray } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { seatsOfferedIn } from '../organization/store.ts';

/**
 * Sign-up sheets read for the API (organization mode): the sheets whose
 * day is to come or passed in the last SIGNUP_RECENT_DAYS, each with its
 * shifts, who has a place on each (in the order they signed up), and the
 * reader's own place. Owners and admins also read each waitlist and which
 * sign-ups were credited. Every query is held to the workspace.
 */

export type SheetRow = typeof signupSheets.$inferSelect;
export type ShiftRow = typeof signupShifts.$inferSelect;

/** Who is reading, whether they keep the sheets (an owner or admin), and today (UTC). */
export type SheetReader = { userId: string; mayKeep: boolean; today: string };

type Lock = 'update' | 'share';

const DAY_MS = 86_400_000;

/** The day `days` before `day`. */
function daysBefore(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - days * DAY_MS).toISOString().slice(0, 10);
}

/** This workspace's sheet, or a 404; locked when asked. */
export async function sheetIn(
  db: Executor,
  workspaceId: string,
  sheetId: string,
  { lock }: { lock?: Lock } = {},
): Promise<SheetRow> {
  if (!isUuid(sheetId)) throw ApiError.notFound('Sign-up sheet not found');
  const query = db
    .select()
    .from(signupSheets)
    .where(and(eq(signupSheets.id, sheetId), eq(signupSheets.workspaceId, workspaceId)));
  const [row] = lock ? await query.for(lock) : await query;
  if (!row) throw ApiError.notFound('Sign-up sheet not found');
  return row;
}

/** A shift on this sheet, or a 404; locked for update when asked. */
export async function shiftIn(
  db: Executor,
  sheet: SheetRow,
  shiftId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<ShiftRow> {
  if (!isUuid(shiftId)) throw ApiError.notFound('Shift not found');
  const query = db
    .select()
    .from(signupShifts)
    .where(
      and(
        eq(signupShifts.id, shiftId),
        eq(signupShifts.sheetId, sheet.id),
        eq(signupShifts.workspaceId, sheet.workspaceId),
      ),
    );
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw ApiError.notFound('Shift not found');
  return row;
}

/** Whether a sheet takes sign-ups and leaving now: not closed, and its day has not passed. */
export const isOpen = (sheet: SheetRow, today: string) =>
  sheet.closedAt === null && sheet.heldOn >= today;

type EntryJoined = typeof signupEntries.$inferSelect & { name: string; username: string };

/** The sign-ups on these shifts with each person's name, in the order they signed up. */
async function entriesOn(db: Executor, workspaceId: string, shiftIds: readonly string[]) {
  if (shiftIds.length === 0) return [];
  const rows = await db
    .select({ entry: signupEntries, name: users.name, username: users.username })
    .from(signupEntries)
    .innerJoin(users, eq(users.id, signupEntries.memberId))
    .where(
      and(
        eq(signupEntries.workspaceId, workspaceId),
        inArray(signupEntries.shiftId, [...shiftIds]),
      ),
    )
    .orderBy(asc(signupEntries.signedUpAt), asc(signupEntries.id));
  return rows.map((row): EntryJoined => ({ ...row.entry, name: row.name, username: row.username }));
}

const personOf = (entry: EntryJoined) => ({
  id: entry.memberId,
  name: entry.name,
  username: entry.username,
});

/** A shift as the reader sees it: places, who has one, their own, and for a keeper the waitlist. */
function shiftView(shift: ShiftRow, entries: readonly EntryJoined[], reader: SheetReader) {
  const placed = entries.filter((entry) => !entry.waitlisted);
  const waiting = entries.filter((entry) => entry.waitlisted);
  const own = entries.find((entry) => entry.memberId === reader.userId);
  const place = own?.waitlisted ? waiting.indexOf(own) + 1 : null;
  return {
    id: shift.id,
    label: shift.label,
    startsAt: shift.startsMinute === null ? null : timeOfMinutes(shift.startsMinute),
    endsAt: shift.endsMinute === null ? null : timeOfMinutes(shift.endsMinute),
    spots: shift.spots,
    hours: hoursOfQuarters(shift.quarters),
    taken: placed.length,
    waiting: waiting.length,
    people: placed.map((entry) => ({
      ...personOf(entry),
      signupId: reader.mayKeep ? entry.id : null,
      credited: reader.mayKeep ? entry.creditedAt !== null : null,
    })),
    waitlist: reader.mayKeep ? waiting.map(personOf) : [],
    mine: own
      ? {
          status: own.waitlisted ? ('waiting' as const) : ('taken' as const),
          place,
          credited: own.creditedAt !== null,
        }
      : null,
  };
}

function sheetView(
  sheet: SheetRow,
  shifts: readonly ShiftRow[],
  entries: readonly EntryJoined[],
  reader: SheetReader,
) {
  return {
    id: sheet.id,
    title: sheet.title,
    heldOn: sheet.heldOn,
    place: sheet.place,
    note: sheet.note,
    closedAt: sheet.closedAt,
    open: isOpen(sheet, reader.today),
    held: sheet.heldOn <= reader.today,
    createdAt: sheet.createdAt,
    shifts: shifts
      .filter((shift) => shift.sheetId === sheet.id)
      .map((shift) =>
        shiftView(
          shift,
          entries.filter((entry) => entry.shiftId === shift.id),
          reader,
        ),
      ),
  };
}

export type SheetView = ReturnType<typeof sheetView>;

/** These sheets as the reader sees them, with their shifts and sign-ups read once. */
async function viewsOf(
  db: Executor,
  workspaceId: string,
  sheets: readonly SheetRow[],
  reader: SheetReader,
): Promise<SheetView[]> {
  if (sheets.length === 0) return [];
  const shifts = await db
    .select()
    .from(signupShifts)
    .where(
      and(
        eq(signupShifts.workspaceId, workspaceId),
        inArray(
          signupShifts.sheetId,
          sheets.map((sheet) => sheet.id),
        ),
      ),
    )
    .orderBy(asc(signupShifts.position), asc(signupShifts.id));
  const entries = await entriesOn(
    db,
    workspaceId,
    shifts.map((shift) => shift.id),
  );
  return sheets.map((sheet) => sheetView(sheet, shifts, entries, reader));
}

/** One sheet as the reader sees it. */
export async function oneSheet(
  db: Executor,
  workspaceId: string,
  sheetId: string,
  reader: SheetReader,
) {
  const sheet = await sheetIn(db, workspaceId, sheetId);
  const [view] = await viewsOf(db, workspaceId, [sheet], reader);
  return view!;
}

/**
 * The sheets for the page: those to come, soonest first, then those passed
 * in the last SIGNUP_RECENT_DAYS, latest first.
 */
export async function sheetsFor(db: Executor, workspaceId: string, reader: SheetReader) {
  const rows = await db
    .select()
    .from(signupSheets)
    .where(
      and(
        eq(signupSheets.workspaceId, workspaceId),
        gte(signupSheets.heldOn, daysBefore(reader.today, SIGNUP_RECENT_DAYS)),
      ),
    )
    .orderBy(asc(signupSheets.heldOn), asc(signupSheets.createdAt), asc(signupSheets.id))
    .limit(SIGNUP_SHEETS_MAX);
  const coming = rows.filter((sheet) => sheet.heldOn >= reader.today);
  const passed = rows.filter((sheet) => sheet.heldOn < reader.today).reverse();
  return {
    mayKeep: reader.mayKeep,
    today: reader.today,
    sheets: await viewsOf(db, workspaceId, [...coming, ...passed], reader),
  };
}

/**
 * The sheets held from `firstDay` to `lastDay` for the calendar week, by
 * day then title, each saying whether it is closed and whether `userId`
 * holds a place on one of its shifts (the waitlist is not a place). None
 * where seats are not offered; the caller decides who may read them.
 */
export async function sheetsOnDays(
  db: Executor,
  workspaceId: string,
  userId: string,
  firstDay: string,
  lastDay: string,
) {
  if (!(await seatsOfferedIn(db, workspaceId))) return [];
  const sheets = await db
    .select({
      id: signupSheets.id,
      title: signupSheets.title,
      heldOn: signupSheets.heldOn,
      closedAt: signupSheets.closedAt,
    })
    .from(signupSheets)
    .where(
      and(
        eq(signupSheets.workspaceId, workspaceId),
        between(signupSheets.heldOn, firstDay, lastDay),
      ),
    )
    .orderBy(asc(signupSheets.heldOn), asc(signupSheets.title), asc(signupSheets.id))
    .limit(SIGNUP_SHEETS_MAX);
  if (sheets.length === 0) return [];
  const placed = await db
    .selectDistinct({ sheetId: signupShifts.sheetId })
    .from(signupEntries)
    .innerJoin(
      signupShifts,
      and(
        eq(signupShifts.id, signupEntries.shiftId),
        eq(signupShifts.workspaceId, signupEntries.workspaceId),
      ),
    )
    .where(
      and(
        eq(signupEntries.workspaceId, workspaceId),
        eq(signupEntries.memberId, userId),
        eq(signupEntries.waitlisted, false),
        inArray(
          signupShifts.sheetId,
          sheets.map((sheet) => sheet.id),
        ),
      ),
    );
  const mine = new Set(placed.map((row) => row.sheetId));
  return sheets.map(({ closedAt, ...sheet }) => ({
    ...sheet,
    closed: closedAt !== null,
    mine: mine.has(sheet.id),
  }));
}
