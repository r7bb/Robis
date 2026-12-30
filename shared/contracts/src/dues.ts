/**
 * The dues record (organization mode): for each dues period, such as a
 * term's membership dues, whether each member paid, was let off (waived),
 * or has no mark yet. A record only: no money moves through Robis, and
 * nobody pays through it. Kept by the owners and admins and by whoever
 * holds the paying seat today; every other member reads only their own
 * line. The limits live here, for the API, the database and the web app.
 */

/** What a keeper marks against a member: paid, or let off. No mark means not paid yet. */
export const DUES_MARKS = ['paid', 'waived'] as const;
export type DuesMark = (typeof DUES_MARKS)[number];

/** Periods in use in one workspace at once; archived ones do not count. */
export const DUES_PERIODS_MAX = 20;
/** A period's name, such as "Dues 2026 to 2027". */
export const DUES_NAME_MAX = 80;
/** A keeper's short note on a mark, such as "paid in cash at the stall". */
export const DUES_NOTE_MAX = 200;
/** People one roster lists at most: more than any club has. */
export const DUES_ROSTER_MAX = 2_000;
