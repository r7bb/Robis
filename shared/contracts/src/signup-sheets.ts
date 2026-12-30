/**
 * Volunteer sign-up sheets (organization mode): an event on a day, such as
 * a food bank morning, with shifts members claim. A full shift keeps a
 * waitlist in order; when a place frees, the first on it moves up. After
 * the day an owner or admin credits the hours of those who showed up to
 * the service hours record. The limits and the time-of-day rules live
 * here, for the API, the database and the web app.
 */

/** A sheet's title, such as "Food bank morning". */
export const SIGNUP_TITLE_MAX = 120;
/** Where it happens, such as "St Mary’s hall". */
export const SIGNUP_PLACE_MAX = 120;
/** A keeper's note on the sheet. */
export const SIGNUP_NOTE_MAX = 500;
/** A shift's label, such as "Sorting tins". */
export const SIGNUP_LABEL_MAX = 80;
/** Shifts on one sheet. */
export const SIGNUP_SHIFTS_MIN = 1;
export const SIGNUP_SHIFTS_MAX = 20;
/** Places on one shift. */
export const SIGNUP_SPOTS_MIN = 1;
export const SIGNUP_SPOTS_MAX = 200;
/** Sheets whose day is still to come, at most, in one workspace: a busy term's worth. */
export const SIGNUP_COMING_MAX = 50;
/** Sheets one read lists at most: upcoming and recent together. */
export const SIGNUP_SHEETS_MAX = 100;
/** Days after its day a sheet stays listed, so its hours can still be credited. */
export const SIGNUP_RECENT_DAYS = 60;
/** Sign-ups one credit names at most: every place on the largest sheet. */
export const SIGNUP_CREDIT_MAX = SIGNUP_SHIFTS_MAX * SIGNUP_SPOTS_MAX;

/** Minutes in a day: a time of day is a minute from 0 to 1439. */
const DAY_MINUTES = 24 * 60;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** A time of day as "HH:MM" (24 hours), into minutes after midnight; null for anything else. */
export function minutesOfTime(time: string): number | null {
  const match = TIME_PATTERN.exec(time);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Minutes after midnight as "HH:MM": 570 is "09:30". */
export function timeOfMinutes(minutes: number): string {
  const within = ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  const hours = String(Math.floor(within / 60)).padStart(2, '0');
  return `${hours}:${String(within % 60).padStart(2, '0')}`;
}

/** A shift's times, as minutes after midnight; both null when it gives none. */
export type ShiftTimes = { startsMinute: number | null; endsMinute: number | null };

/**
 * Whether two shifts on one day overlap: each has a start and an end, and
 * one starts before the other ends. A shift without times overlaps
 * nothing, as nobody can say when it is. Touching ends (9 to 12, then 12 to
 * 3) do not overlap.
 */
export function shiftsOverlap(a: ShiftTimes, b: ShiftTimes): boolean {
  if (a.startsMinute === null || a.endsMinute === null) return false;
  if (b.startsMinute === null || b.endsMinute === null) return false;
  return a.startsMinute < b.endsMinute && b.startsMinute < a.endsMinute;
}

/**
 * The one name of the reminder the day before a shift, for one sign-up:
 * its holder is told once however often the sweep runs or the worker
 * restarts, and a sheet moved to another day is told again for its new day.
 */
export function signupTomorrowKey(signupId: string, heldOn: string): string {
  return `signup:${signupId}:tomorrow:${heldOn}`;
}
