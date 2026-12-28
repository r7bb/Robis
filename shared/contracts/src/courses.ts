/**
 * A course above team workspaces: an instructor's course (a name, a term
 * and an optional code), its instructors, and the course mode teams linked
 * to it. Instructors read each linked team the way the team's observer
 * does (`course.ts`), and nothing more. No React and no database here.
 */

export const COURSE_NAME_MAX = 120;
export const COURSE_TERM_MAX = 60;
export const COURSE_CODE_MAX = 32;
/** Instructors on one course, the owner included. */
export const COURSE_INSTRUCTORS_MAX = 12;
/** Teams linked to or asked to join one course. */
export const COURSE_TEAMS_MAX = 120;
/** Courses one person may teach at once. */
export const COURSES_PER_PERSON_MAX = 40;

/**
 * The limits on "Form teams", which sends many invitations at once (each
 * an email to someone who has not asked for it).
 */
/** Course invitations one account may make in a day while it is new, and after. */
export const COURSE_INVITES_PER_DAY_NEW = 100;
export const COURSE_INVITES_PER_DAY = 400;
/** An account is new for this long, for the daily budget above. */
export const COURSE_NEW_ACCOUNT_DAYS = 14;
/** An account makes teams only once it is this old. */
export const COURSE_TEAMS_MIN_ACCOUNT_HOURS = 72;
/** Course invitation mails one address gets in a week, from everyone together. */
export const COURSE_INVITE_MAILS_PER_ADDRESS_WEEK = 2;
/** Workspaces made through courses that one account may have at once. */
export const COURSE_MADE_TEAMS_MAX = 200;
/** A course invitation, and an invitation to teach, stands this long. */
export const COURSE_INVITATION_DAYS = 30;
/** A roster not made into teams is deleted after this long. */
export const COURSE_ROSTER_DAYS = 7;
/** Requests to join waiting on one team at once. */
export const COURSE_LINK_REQUESTS_MAX = 5;
/** Teams one person may ask to join their courses in a day. */
export const COURSE_ASKS_PER_DAY = 20;

/** Who someone is on a course: whoever made it, or an instructor they added. */
export const COURSE_ROLES = ['owner', 'instructor'] as const;
export type CourseRole = (typeof COURSE_ROLES)[number];

/** A team on a course: asked to join and waiting for its owner, or linked. */
export const COURSE_TEAM_STATES = ['requested', 'linked'] as const;
export type CourseTeamState = (typeof COURSE_TEAM_STATES)[number];

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/**
 * The workspace a pasted address or id names: the first id in it, lower
 * case, or null. A team shares its address (`/workspaces/<id>/...`) or the
 * id alone; either works.
 */
export function workspaceIdIn(text: string): string | null {
  const found = UUID.exec(text.trim());
  return found ? found[0].toLowerCase() : null;
}
