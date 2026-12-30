import type { AuthenticatedUser } from '@robis/auth';
import { type Executor, signupEntries, signupSheets, signupShifts } from '@robis/database';
import type { FeedEvent } from '@robis/shared';
import { and, asc, between, eq, inArray } from 'drizzle-orm';
import { placesOf } from '../org-dates/store.ts';

/**
 * Sign-up shifts in someone's calendar feed: each shift they hold a place
 * on (never the waitlist, which may not become one), on its sheet's day.
 * A shift with times shows from its start to its end as floating times,
 * as they are written on the sheet, with no zone; one without, all day.
 * Only where the workspace still offers seats (organization mode on), and
 * none that requires two-factor until they have it, by the same rule as
 * their organization dates. The id is the sign-up's, so a calendar app
 * moves the event when the sheet or shift changes rather than adding one.
 * Nothing about anyone else on the shift. The same shifts, today's and
 * tomorrow's, show on their Your day (`signupSheets.mine`).
 */

type Reader = Pick<AuthenticatedUser, 'id' | 'hasTwoFactor'>;

export type MyShift = {
  signupId: string;
  workspaceId: string;
  workspaceName: string;
  sheetId: string;
  sheetTitle: string;
  heldOn: string;
  place: string | null;
  label: string;
  startsMinute: number | null;
  endsMinute: number | null;
  updatedAt: Date;
};

/** The shifts `user` holds a place on with a day from `firstDay` to `lastDay`, by day. */
export async function myShiftsBetween(
  db: Executor,
  user: Reader,
  firstDay: string,
  lastDay: string,
): Promise<MyShift[]> {
  const nameOf = await placesOf(db, user);
  if (nameOf.size === 0) return [];
  const rows = await db
    .select({
      signupId: signupEntries.id,
      workspaceId: signupEntries.workspaceId,
      sheetId: signupSheets.id,
      sheetTitle: signupSheets.title,
      heldOn: signupSheets.heldOn,
      place: signupSheets.place,
      label: signupShifts.label,
      startsMinute: signupShifts.startsMinute,
      endsMinute: signupShifts.endsMinute,
      sheetUpdatedAt: signupSheets.updatedAt,
      shiftUpdatedAt: signupShifts.updatedAt,
    })
    .from(signupEntries)
    .innerJoin(
      signupShifts,
      and(
        eq(signupShifts.id, signupEntries.shiftId),
        eq(signupShifts.workspaceId, signupEntries.workspaceId),
      ),
    )
    .innerJoin(
      signupSheets,
      and(
        eq(signupSheets.id, signupShifts.sheetId),
        eq(signupSheets.workspaceId, signupShifts.workspaceId),
      ),
    )
    .where(
      and(
        eq(signupEntries.memberId, user.id),
        eq(signupEntries.waitlisted, false),
        inArray(signupEntries.workspaceId, [...nameOf.keys()]),
        between(signupSheets.heldOn, firstDay, lastDay),
      ),
    )
    .orderBy(asc(signupSheets.heldOn), asc(signupShifts.startsMinute), asc(signupEntries.id));
  return rows.map(({ sheetUpdatedAt, shiftUpdatedAt, ...row }) => ({
    ...row,
    workspaceName: nameOf.get(row.workspaceId) ?? '',
    updatedAt: sheetUpdatedAt > shiftUpdatedAt ? sheetUpdatedAt : shiftUpdatedAt,
  }));
}

/** One shift someone holds a place on, as an event. */
export function shiftEvent(shift: MyShift, webOrigin: string): FeedEvent {
  const timed = shift.startsMinute !== null && shift.endsMinute !== null;
  const where = shift.place ? ` At ${shift.place}.` : '';
  return {
    uid: `signup-${shift.signupId}@robis`,
    when: timed
      ? { day: shift.heldOn, startsMinute: shift.startsMinute!, endsMinute: shift.endsMinute! }
      : { day: shift.heldOn },
    title: `${shift.label}: ${shift.sheetTitle}`,
    description: `Your place on this shift.${where} In ${shift.workspaceName}, on Robis.`,
    url: webOrigin ? `${webOrigin}/workspaces/${shift.workspaceId}/seats/signups` : null,
    canceled: false,
    updatedAt: shift.updatedAt,
  };
}
