import { hoursOfQuarters } from '@robis/shared';
import type { YearbookEvent } from './content.ts';

/**
 * A yearbook's events (X4): one sign-up sheet held in its period, worked
 * out as totals from its rows. Only whether each sign-up holds a place and
 * whether its hours stand credited comes in; who signed up never does, and
 * nothing about a person goes out.
 */

type EventSheet = { title: string; heldOn: string; place: string | null };
type EventShift = { id: string; spots: number; quarters: number };
type EventSignup = {
  shiftId: string;
  waitlisted: boolean;
  creditedAt: Date | null;
  /** The service hours entry the credit made; null once that entry has gone. */
  serviceHoursId: string | null;
};

/** Credited, and the service hours entry the credit made is still there. */
const creditStands = (signup: EventSignup) =>
  signup.creditedAt !== null && signup.serviceHoursId !== null;

/**
 * The sheet as totals: its shifts, every place on them, the places taken
 * (the waitlist holds none) and the hours credited, each credit its own
 * shift's hours. Sign-ups on another sheet's shifts count for nothing.
 */
export function yearbookEvent(
  sheet: EventSheet,
  shifts: readonly EventShift[],
  signups: readonly EventSignup[],
): YearbookEvent {
  const quartersOf = new Map(shifts.map((shift) => [shift.id, shift.quarters]));
  const placed = signups.filter((signup) => quartersOf.has(signup.shiftId) && !signup.waitlisted);
  const creditedQuarters = placed
    .filter(creditStands)
    .reduce((sum, signup) => sum + (quartersOf.get(signup.shiftId) ?? 0), 0);
  return {
    title: sheet.title,
    heldOn: sheet.heldOn,
    place: sheet.place,
    shifts: shifts.length,
    places: shifts.reduce((sum, shift) => sum + shift.spots, 0),
    taken: placed.length,
    hoursCredited: hoursOfQuarters(creditedQuarters),
  };
}
