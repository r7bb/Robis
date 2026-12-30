import { notify, publishEvent, signupEntries, signupShifts, type Tx } from '@robis/database';
import { shiftsOverlap } from '@robis/shared';
import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { holdMembership } from '../service-hours/write.ts';
import { isOpen, type SheetRow, type ShiftRow, sheetIn, shiftIn } from './store.ts';

/**
 * Places on a sheet's shifts (organization mode), each inside the
 * caller's transaction: a member signs up or joins a full shift's
 * waitlist, and leaves; when a place frees, the first on the waitlist
 * moves up and is told. Locks are taken in one order everywhere, so no
 * two writes wait on each other: the member's place in the workspace,
 * then the sheet, then its shifts. The sheet's lock is what keeps a
 * member's own sign-ups on it from crossing; the shift's, taken for
 * update before its places are counted, is what keeps two sign-ups at
 * once from filling one place twice.
 */

type Placing = { workspaceId: string; sheetId: string; shiftId: string; today: string };

/** A sheet that takes sign-ups and leaving now, or a 409 saying why not. */
function assertOpen(sheet: SheetRow, today: string) {
  if (sheet.closedAt !== null) {
    throw ApiError.conflict('This sheet is closed to sign-ups', 'sheet_closed');
  }
  if (!isOpen(sheet, today)) throw ApiError.conflict('This sheet’s day has passed', 'day_passed');
}

/** The member's place in the workspace, held shared, or a 404 when they have none. */
async function holdMember(tx: Tx, workspaceId: string, memberId: string) {
  if (!(await holdMembership(tx, workspaceId, memberId, 'share'))) {
    throw ApiError.notFound('Workspace not found');
  }
}

/** Places taken on a shift (not the waitlist): count under the shift's lock. */
async function takenOn(tx: Tx, shift: ShiftRow): Promise<number> {
  const [row] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(signupEntries)
    .where(
      and(
        eq(signupEntries.workspaceId, shift.workspaceId),
        eq(signupEntries.shiftId, shift.id),
        eq(signupEntries.waitlisted, false),
      ),
    );
  return row?.n ?? 0;
}

/** The member's sign-ups on this sheet, with each shift's times. */
async function ownOnSheet(tx: Tx, sheet: SheetRow, memberId: string) {
  return tx
    .select({
      shiftId: signupEntries.shiftId,
      startsMinute: signupShifts.startsMinute,
      endsMinute: signupShifts.endsMinute,
    })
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
        eq(signupEntries.workspaceId, sheet.workspaceId),
        eq(signupShifts.sheetId, sheet.id),
        eq(signupEntries.memberId, memberId),
      ),
    );
}

/**
 * Sign the member up for a shift: a place while one is free, otherwise
 * the end of its waitlist. Once a shift, and never two shifts on one sheet
 * whose times overlap (the waitlist counts, as it may become a place).
 */
export async function joinShift(tx: Tx, memberId: string, asked: Placing) {
  await holdMember(tx, asked.workspaceId, memberId);
  const sheet = await sheetIn(tx, asked.workspaceId, asked.sheetId, { lock: 'update' });
  assertOpen(sheet, asked.today);
  const shift = await shiftIn(tx, sheet, asked.shiftId, { lock: true });
  const own = await ownOnSheet(tx, sheet, memberId);
  if (own.some((entry) => entry.shiftId === shift.id)) {
    throw ApiError.conflict('You are already signed up for this shift', 'already_signed_up');
  }
  if (own.some((entry) => shiftsOverlap(entry, shift))) {
    throw ApiError.conflict('This shift overlaps one you signed up for', 'overlap');
  }
  const waitlisted = (await takenOn(tx, shift)) >= shift.spots;
  await tx
    .insert(signupEntries)
    .values({ workspaceId: asked.workspaceId, shiftId: shift.id, memberId, waitlisted });
  return { sheet, waitlisted };
}

/**
 * Take the member off a shift, or its waitlist. A place they leave goes
 * to the first on the waitlist, in the same transaction.
 */
export async function leaveShift(tx: Tx, memberId: string, asked: Placing) {
  await holdMember(tx, asked.workspaceId, memberId);
  const sheet = await sheetIn(tx, asked.workspaceId, asked.sheetId, { lock: 'update' });
  assertOpen(sheet, asked.today);
  const shift = await shiftIn(tx, sheet, asked.shiftId, { lock: true });
  const [credited] = await tx
    .select({ id: signupEntries.id })
    .from(signupEntries)
    .where(
      and(
        eq(signupEntries.workspaceId, asked.workspaceId),
        eq(signupEntries.shiftId, shift.id),
        eq(signupEntries.memberId, memberId),
        isNotNull(signupEntries.creditedAt),
      ),
    );
  // Hours already credited for the place: leaving would free it for a
  // second credit.
  if (credited)
    throw ApiError.conflict('Your hours for this shift are already credited', 'credited');
  const [gone] = await tx
    .delete(signupEntries)
    .where(
      and(
        eq(signupEntries.workspaceId, asked.workspaceId),
        eq(signupEntries.shiftId, shift.id),
        eq(signupEntries.memberId, memberId),
      ),
    )
    .returning({ waitlisted: signupEntries.waitlisted });
  if (!gone) throw ApiError.notFound('You are not signed up for this shift');
  if (!gone.waitlisted) await moveUp(tx, sheet, shift);
  return sheet;
}

/**
 * Fill a shift's free places from its waitlist, first in line first, and
 * tell each person moved up. The caller holds the sheet's and the shift's
 * locks. Nothing moves once the sheet's day has passed: a place after the
 * event is no place.
 */
export async function moveUp(tx: Tx, sheet: SheetRow, shift: ShiftRow, today?: string) {
  if (today !== undefined && sheet.heldOn < today) return;
  const free = shift.spots - (await takenOn(tx, shift));
  if (free <= 0) return;
  const next = await tx
    .select({ id: signupEntries.id, memberId: signupEntries.memberId })
    .from(signupEntries)
    .where(
      and(
        eq(signupEntries.workspaceId, shift.workspaceId),
        eq(signupEntries.shiftId, shift.id),
        eq(signupEntries.waitlisted, true),
      ),
    )
    .orderBy(asc(signupEntries.signedUpAt), asc(signupEntries.id))
    .limit(free)
    .for('update');
  if (next.length === 0) return;
  await tx
    .update(signupEntries)
    .set({ waitlisted: false })
    .where(
      and(
        eq(signupEntries.workspaceId, shift.workspaceId),
        inArray(
          signupEntries.id,
          next.map((row) => row.id),
        ),
      ),
    );
  await tellMovedUp(tx, sheet, shift, next);
}

/**
 * "You have a place on Sorting tins": to each person moved up from the
 * waitlist, in the inbox (and by email or push where they have that on).
 * Nobody is named as having left. Once per sign-up.
 */
async function tellMovedUp(
  tx: Tx,
  sheet: SheetRow,
  shift: ShiftRow,
  moved: readonly { id: string; memberId: string }[],
) {
  await notify(
    tx,
    moved.map((row) => ({
      userId: row.memberId,
      workspaceId: sheet.workspaceId,
      actorId: null,
      kind: 'signup_sheet',
      entityType: 'signup_sheet',
      entityId: sheet.id,
      dedupeKey: `signup:${row.id}:moved_up`,
      payload: {
        sheetId: sheet.id,
        title: sheet.title,
        body: shift.label,
        heldOn: sheet.heldOn,
      },
    })),
  );
}

/**
 * Someone leaving a workspace, or removed from it, takes their sign-ups
 * there with them. Where they had a place on a sheet whose day has not
 * passed, the first on that shift's waitlist moves up and is told. Locks
 * in the usual order: their place in the workspace (held for update, so a
 * sign-up in flight finishes first or finds them gone), then each sheet
 * and shift they were on, in id order.
 */
export async function forgetSignups(tx: Tx, workspaceId: string, userId: string, today: string) {
  await holdMembership(tx, workspaceId, userId, 'update');
  const theirs = await tx
    .select({ shiftId: signupEntries.shiftId, sheetId: signupShifts.sheetId })
    .from(signupEntries)
    .innerJoin(signupShifts, eq(signupShifts.id, signupEntries.shiftId))
    .where(and(eq(signupEntries.workspaceId, workspaceId), eq(signupEntries.memberId, userId)));
  if (theirs.length === 0) return;
  const sheetIds = [...new Set(theirs.map((row) => row.sheetId))].sort();
  const sheets = new Map<string, SheetRow>();
  for (const sheetId of sheetIds) {
    sheets.set(sheetId, await sheetIn(tx, workspaceId, sheetId, { lock: 'update' }));
  }
  const shifts = await tx
    .select()
    .from(signupShifts)
    .where(
      and(
        eq(signupShifts.workspaceId, workspaceId),
        inArray(
          signupShifts.id,
          theirs.map((row) => row.shiftId),
        ),
      ),
    )
    .orderBy(asc(signupShifts.id))
    .for('update');
  const gone = await tx
    .delete(signupEntries)
    .where(and(eq(signupEntries.workspaceId, workspaceId), eq(signupEntries.memberId, userId)))
    .returning({ shiftId: signupEntries.shiftId, waitlisted: signupEntries.waitlisted });
  const freed = new Set(gone.filter((row) => !row.waitlisted).map((row) => row.shiftId));
  for (const shift of shifts) {
    const sheet = sheets.get(shift.sheetId);
    if (sheet && freed.has(shift.id)) await moveUp(tx, sheet, shift, today);
  }
  await publishEvent(tx, { type: 'signup_sheets.changed', workspaceId, actorId: null });
}
