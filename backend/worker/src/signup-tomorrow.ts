import {
  type Database,
  notify,
  signupEntries,
  signupSheets,
  signupShifts,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  dayAfter,
  type NotificationChange,
  ROSTER_ROLES,
  seatToday,
  signupTomorrowKey,
  timeOfMinutes,
} from '@robis/shared';
import { log } from '@robis/telemetry/log';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';

/** The job that reminds each volunteer of their shift, the day before. */
export const SIGNUP_TOMORROW_JOB = 'signups.tomorrow';

/**
 * How often it looks: every quarter of an hour. Any pass during the day
 * before will do, so this only sets how soon after midnight UTC it goes.
 */
export const SIGNUP_TOMORROW_INTERVAL_MS = 15 * 60_000;

type Sheet = {
  id: string;
  workspaceId: string;
  title: string;
  heldOn: string;
  place: string | null;
};

/**
 * Who on this sheet is to hear, read at the moment of telling: each person
 * holding a place (not on the waitlist, not yet credited) who is still on
 * the club's roster (owner, admin or member, a person and not an agent,
 * account not deleted), with their shift. Joined to the sheet as it was
 * read, still open, on the same day, in a workspace still in organization
 * mode: one closed, moved or switched off in between tells nobody here.
 */
async function placesNow(db: Database, sheet: Sheet) {
  return db
    .select({
      signupId: signupEntries.id,
      userId: signupEntries.memberId,
      label: signupShifts.label,
      startsMinute: signupShifts.startsMinute,
      endsMinute: signupShifts.endsMinute,
    })
    .from(signupEntries)
    .innerJoin(signupShifts, eq(signupShifts.id, signupEntries.shiftId))
    .innerJoin(signupSheets, eq(signupSheets.id, signupShifts.sheetId))
    .innerJoin(workspaces, eq(workspaces.id, signupSheets.workspaceId))
    .innerJoin(users, eq(users.id, signupEntries.memberId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.userId, users.id),
        eq(workspaceMembers.workspaceId, signupSheets.workspaceId),
      ),
    )
    .where(
      and(
        eq(signupSheets.id, sheet.id),
        eq(signupSheets.heldOn, sheet.heldOn),
        isNull(signupSheets.closedAt),
        eq(workspaces.organizationMode, true),
        eq(signupEntries.waitlisted, false),
        isNull(signupEntries.creditedAt),
        // The roster, as backend/api/src/organization/roster.ts reads it.
        inArray(workspaceMembers.role, ROSTER_ROLES),
        eq(users.kind, 'human'),
        isNull(users.deletedAt),
      ),
    )
    .orderBy(asc(signupShifts.position), asc(signupEntries.signedUpAt));
}

/** Remind everyone with a place on one sheet, once each, of their shift tomorrow. */
async function tellAbout(db: Database, sheet: Sheet) {
  const places = await placesNow(db, sheet);
  await notify(
    db,
    places.map((place) => ({
      userId: place.userId,
      workspaceId: sheet.workspaceId,
      actorId: null,
      kind: 'signup_sheet',
      entityType: 'signup_sheet',
      entityId: sheet.id,
      // The sign-up and the day are the key: told once, and again only if
      // the sheet moves to another day.
      dedupeKey: signupTomorrowKey(place.signupId, sheet.heldOn),
      payload: {
        sheetId: sheet.id,
        title: sheet.title,
        body: place.label,
        heldOn: sheet.heldOn,
        // Not a move up from the waitlist: the reminder the day before.
        change: 'tomorrow' satisfies NotificationChange,
        ...(place.startsMinute !== null && place.endsMinute !== null
          ? {
              shiftFrom: timeOfMinutes(place.startsMinute),
              shiftTo: timeOfMinutes(place.endsMinute),
            }
          : {}),
        ...(sheet.place ? { place: sheet.place } : {}),
      },
    })),
  );
}

/**
 * The day before a sign-up sheet's day (a UTC calendar day, as the sheets
 * read it), everyone holding a place on one of its shifts hears which
 * shift, when and where: the single best way to cut no-shows. Every pass
 * reads the sheets afresh, so one closed, moved or in a workspace that
 * left organization mode since is not told of. Each person's settings
 * (`signup_sheet` turned off means nothing), paused pushes and quiet hours
 * are applied by `notify`, which also makes each reminder at most once,
 * however often the sweep runs or the worker restarts. Days off do not
 * stop it: a shift is something someone chose, often on a day off, and
 * someone away who forgot it is best told, so they can free the place for
 * the waitlist. One sheet that fails is logged and the rest still go.
 */
export async function runSignupTomorrowScan(db: Database, now: Date = new Date()) {
  const tomorrow = dayAfter(seatToday(now));
  const due = await db
    .select({
      id: signupSheets.id,
      workspaceId: signupSheets.workspaceId,
      title: signupSheets.title,
      heldOn: signupSheets.heldOn,
      place: signupSheets.place,
    })
    .from(signupSheets)
    .innerJoin(workspaces, eq(workspaces.id, signupSheets.workspaceId))
    .where(
      and(
        eq(signupSheets.heldOn, tomorrow),
        isNull(signupSheets.closedAt),
        eq(workspaces.organizationMode, true),
      ),
    )
    .orderBy(asc(signupSheets.id));

  for (const sheet of due) {
    try {
      await tellAbout(db, sheet);
    } catch (error) {
      log.error('signups.tomorrow: one sheet failed; the rest go on', {
        err: error,
        sheetId: sheet.id,
      });
    }
  }
}
