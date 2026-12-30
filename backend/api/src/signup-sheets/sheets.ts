import {
  type AuditActor,
  holdLock,
  recordAudit,
  signupEntries,
  signupSheets,
  signupShifts,
  type Tx,
} from '@robis/database';
import { SIGNUP_COMING_MAX, shiftsOverlap } from '@robis/shared';
import { and, asc, eq, gte, inArray, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { moveUp } from './places.ts';
import { type SheetRow, type ShiftRow, sheetIn } from './store.ts';

/**
 * An owner's or admin's writes to sign-up sheets (organization mode), each
 * inside the caller's transaction: make one, change it and its shifts,
 * close and reopen it, and delete one nobody has signed up for. The routes
 * check who may; these keep the rules. Each is an audit event
 * (`signup_sheet.*`) with the sheet's title and day: a sheet names an
 * event, never a person.
 */

type Actor = AuditActor & { id: string };

export type ShiftInput = {
  /** On an edit, the shift being kept. */
  id?: string;
  label: string;
  startsMinute: number | null;
  endsMinute: number | null;
  spots: number;
  quarters: number;
};

export type SheetInput = {
  title: string;
  heldOn: string;
  place: string | null;
  note: string | null;
  shifts: readonly ShiftInput[];
};

type Keeping = { workspaceId: string; sheetId: string };

/** A sheet's day: today or later (UTC). */
function assertDayToCome(heldOn: string, today: string) {
  if (heldOn < today) throw ApiError.badRequest('Pick today or a day after it', 'day_passed');
}

async function audit(tx: Tx, actor: Actor, sheet: SheetRow, eventType: string) {
  await recordAudit(tx, actor, {
    workspaceId: sheet.workspaceId,
    entityType: 'signup_sheet',
    entityId: sheet.id,
    eventType,
    payload: { title: sheet.title, heldOn: sheet.heldOn },
  });
}

/** A shift's columns from what was asked, at its place in the list. */
const shiftValues = (shift: ShiftInput, position: number) => ({
  position,
  label: shift.label,
  startsMinute: shift.startsMinute,
  endsMinute: shift.endsMinute,
  spots: shift.spots,
  quarters: shift.quarters,
});

/**
 * At most SIGNUP_COMING_MAX sheets wait for their day at once, so the page
 * never runs past what one read lists. Counted under a lock on the
 * workspace's sheets, so two made at once cannot both slip past.
 */
async function assertRoomForSheet(tx: Tx, workspaceId: string, today: string) {
  await holdLock(tx, `signup-sheets:${workspaceId}`);
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(signupSheets)
    .where(and(eq(signupSheets.workspaceId, workspaceId), gte(signupSheets.heldOn, today)));
  if ((row?.n ?? 0) >= SIGNUP_COMING_MAX) {
    throw ApiError.conflict(
      `A workspace keeps at most ${SIGNUP_COMING_MAX} sheets to come: delete or wait for one first`,
      'too_many',
    );
  }
}

/** Make a sheet with its shifts, in the order given. */
export async function createSheet(
  tx: Tx,
  actor: Actor,
  asked: { workspaceId: string; input: SheetInput; today: string },
) {
  const { workspaceId, input } = asked;
  assertDayToCome(input.heldOn, asked.today);
  await assertRoomForSheet(tx, workspaceId, asked.today);
  const [made] = await tx
    .insert(signupSheets)
    .values({
      workspaceId,
      title: input.title,
      heldOn: input.heldOn,
      place: input.place,
      note: input.note,
      createdBy: actor.id,
    })
    .returning();
  await tx.insert(signupShifts).values(
    input.shifts.map((shift, position) => ({
      workspaceId,
      sheetId: made!.id,
      ...shiftValues(shift, position),
    })),
  );
  await audit(tx, actor, made!, 'signup_sheet.created');
  return made!;
}

/** How many have a place on each of a sheet's shifts, and how many signed up at all. */
async function countsOn(tx: Tx, workspaceId: string, shiftIds: readonly string[]) {
  if (shiftIds.length === 0) return new Map<string, { taken: number; all: number }>();
  const rows = await tx
    .select({
      shiftId: signupEntries.shiftId,
      taken: sql<number>`(count(*) filter (where not ${signupEntries.waitlisted}))::int`,
      all: sql<number>`count(*)::int`,
    })
    .from(signupEntries)
    .where(
      and(
        eq(signupEntries.workspaceId, workspaceId),
        inArray(signupEntries.shiftId, [...shiftIds]),
      ),
    )
    .groupBy(signupEntries.shiftId);
  return new Map(rows.map((row) => [row.shiftId, { taken: row.taken, all: row.all }]));
}

/**
 * Which of the sheet's shifts the edit keeps, drops and adds, refused when
 * it names a shift not on the sheet, drops one someone signed up for, or
 * gives a shift fewer places than are taken.
 */
function planShifts(
  existing: readonly ShiftRow[],
  asked: readonly ShiftInput[],
  counts: Map<string, { taken: number; all: number }>,
) {
  const byId = new Map(existing.map((shift) => [shift.id, shift]));
  const keptIds = asked.flatMap((shift) => (shift.id ? [shift.id] : []));
  if (new Set(keptIds).size !== keptIds.length) {
    throw ApiError.badRequest('Each shift appears once', 'duplicate_shift');
  }
  if (keptIds.some((id) => !byId.has(id))) throw ApiError.notFound('Shift not found');
  const dropped = existing.filter((shift) => !keptIds.includes(shift.id));
  if (dropped.some((shift) => (counts.get(shift.id)?.all ?? 0) > 0)) {
    throw ApiError.conflict(
      'Someone signed up for a shift you removed: keep it, or ask them to leave it first',
      'shift_has_signups',
    );
  }
  for (const shift of asked) {
    const taken = shift.id ? (counts.get(shift.id)?.taken ?? 0) : 0;
    if (shift.spots < taken) {
      throw ApiError.conflict(
        `${taken} people have a place on ${shift.label}: give it at least ${taken}`,
        'spots_below_taken',
      );
    }
  }
  return { dropped };
}

/**
 * Refused when the edit's new times would make two shifts one person holds
 * (a place or the waitlist) overlap, as signing up never lets them hold
 * such a pair. Only shifts kept with times can clash: a new one has nobody.
 */
async function assertNoHeldOverlap(tx: Tx, workspaceId: string, asked: readonly ShiftInput[]) {
  const timed = new Map(
    asked.flatMap((shift) =>
      shift.id && shift.startsMinute !== null && shift.endsMinute !== null
        ? [[shift.id, shift] as const]
        : [],
    ),
  );
  if (timed.size < 2) return;
  const rows = await tx
    .select({ memberId: signupEntries.memberId, shiftId: signupEntries.shiftId })
    .from(signupEntries)
    .where(
      and(
        eq(signupEntries.workspaceId, workspaceId),
        inArray(signupEntries.shiftId, [...timed.keys()]),
      ),
    );
  const held = new Map<string, readonly ShiftInput[]>();
  for (const row of rows) {
    held.set(row.memberId, [...(held.get(row.memberId) ?? []), timed.get(row.shiftId)!]);
  }
  for (const shifts of held.values()) {
    const clash = shifts.some((a, i) => shifts.slice(i + 1).some((b) => shiftsOverlap(a, b)));
    if (clash) {
      throw ApiError.conflict(
        'Someone holds two shifts these times would overlap: keep them apart, or ask them to leave one first',
        'overlap_held',
      );
    }
  }
}

/**
 * Change a sheet and its shifts. Places never shrink below those taken;
 * where a shift gains places before its day, the waitlist moves up.
 */
export async function updateSheet(
  tx: Tx,
  actor: Actor,
  asked: Keeping & { input: SheetInput; today: string },
) {
  const { workspaceId, input } = asked;
  const sheet = await sheetIn(tx, workspaceId, asked.sheetId, { lock: 'update' });
  if (input.heldOn !== sheet.heldOn) assertDayToCome(input.heldOn, asked.today);
  // A sheet whose day had passed, moved to one to come, counts against the limit again.
  if (sheet.heldOn < asked.today && input.heldOn >= asked.today) {
    await assertRoomForSheet(tx, workspaceId, asked.today);
  }
  const existing = await tx
    .select()
    .from(signupShifts)
    .where(and(eq(signupShifts.workspaceId, workspaceId), eq(signupShifts.sheetId, sheet.id)))
    .orderBy(asc(signupShifts.id))
    .for('update');
  const counts = await countsOn(
    tx,
    workspaceId,
    existing.map((shift) => shift.id),
  );
  const { dropped } = planShifts(existing, input.shifts, counts);
  await assertNoHeldOverlap(tx, workspaceId, input.shifts);
  if (dropped.length > 0) {
    await tx.delete(signupShifts).where(
      and(
        eq(signupShifts.workspaceId, workspaceId),
        inArray(
          signupShifts.id,
          dropped.map((shift) => shift.id),
        ),
      ),
    );
  }
  const [after] = await tx
    .update(signupSheets)
    .set({
      title: input.title,
      heldOn: input.heldOn,
      place: input.place,
      note: input.note,
      updatedAt: new Date(),
    })
    .where(and(eq(signupSheets.id, sheet.id), eq(signupSheets.workspaceId, workspaceId)))
    .returning();
  const kept: ShiftRow[] = [];
  for (const [position, shift] of input.shifts.entries()) {
    if (!shift.id) {
      await tx
        .insert(signupShifts)
        .values({ workspaceId, sheetId: sheet.id, ...shiftValues(shift, position) });
      continue;
    }
    const [changed] = await tx
      .update(signupShifts)
      .set({ ...shiftValues(shift, position), updatedAt: new Date() })
      .where(and(eq(signupShifts.id, shift.id), eq(signupShifts.workspaceId, workspaceId)))
      .returning();
    if (changed) kept.push(changed);
  }
  // Where a kept shift gained places, its waitlist moves up into them.
  for (const shift of kept) await moveUp(tx, after!, shift, asked.today);
  await audit(tx, actor, after!, 'signup_sheet.updated');
  return after!;
}

/** Close a sheet to new sign-ups and leaving, or open it again. The same again changes nothing. */
export async function setClosed(tx: Tx, actor: Actor, asked: Keeping & { closed: boolean }) {
  const sheet = await sheetIn(tx, asked.workspaceId, asked.sheetId, { lock: 'update' });
  if ((sheet.closedAt !== null) === asked.closed) return sheet;
  const [after] = await tx
    .update(signupSheets)
    .set({ closedAt: asked.closed ? new Date() : null, updatedAt: new Date() })
    .where(and(eq(signupSheets.id, sheet.id), eq(signupSheets.workspaceId, asked.workspaceId)))
    .returning();
  await audit(tx, actor, after!, asked.closed ? 'signup_sheet.closed' : 'signup_sheet.reopened');
  return after!;
}

/**
 * Delete a sheet nobody has signed up for, waitlist included. One with
 * sign-ups stays, to be closed: people counted on it, and its hours may be
 * credited from it.
 */
export async function deleteSheet(tx: Tx, actor: Actor, asked: Keeping) {
  const sheet = await sheetIn(tx, asked.workspaceId, asked.sheetId, { lock: 'update' });
  const shifts = tx
    .select({ id: signupShifts.id })
    .from(signupShifts)
    .where(
      and(eq(signupShifts.workspaceId, asked.workspaceId), eq(signupShifts.sheetId, sheet.id)),
    );
  const [signed] = await tx
    .select({ id: signupEntries.id })
    .from(signupEntries)
    .where(
      and(eq(signupEntries.workspaceId, asked.workspaceId), inArray(signupEntries.shiftId, shifts)),
    )
    .limit(1);
  if (signed) {
    throw ApiError.conflict(
      'People have signed up for this sheet: close it instead',
      'has_signups',
    );
  }
  await tx
    .delete(signupSheets)
    .where(and(eq(signupSheets.id, sheet.id), eq(signupSheets.workspaceId, asked.workspaceId)));
  await audit(tx, actor, sheet, 'signup_sheet.deleted');
}
