/**
 * A meeting's papers (a board pack): the workspace documents to read
 * before a meeting, in order. Kept here so the API, the web app and the
 * tests agree on the limits.
 */

/** The most papers one meeting carries. */
export const MEETING_PAPERS_MAX = 20;

/** Changes to papers, and marks as read, one person makes in a minute. */
export const MEETING_PAPER_WRITES_PER_MINUTE = 60;

/** How far ahead Your day looks for meetings with papers to read. */
export const MY_PAPERS_AHEAD_DAYS = 7;
