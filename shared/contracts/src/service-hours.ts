/**
 * The service hours record (organization mode): the volunteer hours each
 * member logs for themselves, a day, how long and what they did, and an
 * owner's or admin's approval of each. Hours are kept in whole quarters of
 * an hour, so a sum is exact. The limits live here, for the API, the
 * database and the web app.
 */

/** Where an entry stands: waiting for a keeper, counted, or not counted. */
export const SERVICE_HOURS_STATUSES = ['pending', 'approved', 'declined'] as const;
export type ServiceHoursStatus = (typeof SERVICE_HOURS_STATUSES)[number];

/** Quarters of an hour in an hour: hours are logged in quarter steps. */
export const QUARTERS_PER_HOUR = 4;
/** The least one entry logs: a quarter of an hour. */
export const SERVICE_QUARTERS_MIN = 1;
/** The most one entry logs: a whole day, 24 hours. */
export const SERVICE_QUARTERS_MAX = 96;
/** What the member did, such as "Food bank shift". */
export const SERVICE_WHAT_MAX = 200;
/** The member's own note on an entry. */
export const SERVICE_NOTE_MAX = 500;
/** A keeper's short reason for declining an entry. */
export const SERVICE_REASON_MAX = 200;
/** Entries one member may have waiting at once: a season's worth, and never enough to bury an organization's queue. */
export const SERVICE_PENDING_MAX = 50;
/** Entries one read lists at most, in each of its lists: more than an organization logs in a year. */
export const SERVICE_ENTRIES_MAX = 2_000;
/** People one record lists at most: more than any club has. */
export const SERVICE_ROSTER_MAX = 2_000;
/** The least service hours goal a keeper may set, in whole hours. */
export const SERVICE_GOAL_MIN = 1;
/** The most: far past any term's requirement. */
export const SERVICE_GOAL_MAX = 500;

/** Hours as a number, from whole quarters: 6 quarters is 1.5 hours. */
export function hoursOfQuarters(quarters: number): number {
  return quarters / QUARTERS_PER_HOUR;
}

/** Whole quarters from hours, or null when the hours are not in quarter steps within the limits. */
export function quartersOfHours(hours: number): number | null {
  const quarters = hours * QUARTERS_PER_HOUR;
  if (!Number.isInteger(quarters)) return null;
  return quarters >= SERVICE_QUARTERS_MIN && quarters <= SERVICE_QUARTERS_MAX ? quarters : null;
}
