/**
 * The attendance record (organization mode): across a range of days, how
 * many of the meetings where the chair marked who was present each member
 * was at. Read only, from the presence already kept on each meeting. The
 * limits live here, for the API and the web app.
 */

/** The longest range one record covers, in days: a term or a year, with room to spare. */
export const ATTENDANCE_DAYS_MAX = 400;
/** Meetings one record counts at most, the earliest first: more than an organization holds in a year. */
export const ATTENDANCE_MEETINGS_MAX = 500;
/** People one record lists at most: more than any club has. */
export const ATTENDANCE_ROSTER_MAX = 2_000;
/** The range the page opens on: this many days back to today. */
export const ATTENDANCE_DEFAULT_DAYS = 120;
/** The least attendance expectation a keeper may set, as a whole percentage of meetings. */
export const ATTENDANCE_EXPECTATION_MIN = 1;
/** The most: every meeting. */
export const ATTENDANCE_EXPECTATION_MAX = 100;
