import {
  type AuditActor,
  courseInstructors,
  courseRoster,
  courses,
  courseTeams,
  type Executor,
  holdLock,
  type Tx,
  users,
} from '@robis/database';
import {
  COURSE_ROSTER_DAYS,
  COURSE_TEAMS_MAX,
  canonicalZone,
  formTeams,
  parseRoster,
  type RosterProblem,
} from '@robis/shared';
import { and, asc, count, eq, gt } from 'drizzle-orm';
import { setCourseMode } from '../course/write.ts';
import { ApiError } from '../errors.ts';
import { sendAddressInvitation } from '../routes/invitation-helpers.ts';
import { insertWorkspace } from '../workspaces/create.ts';
import { assertMayMakeTeams, planMail } from './sends.ts';
import { instructorOf } from './store.ts';

/**
 * Forming a course's teams: a roster read, teams proposed from skills and
 * free hours alone (`team-formation.ts`), kept until the instructor makes
 * them, and then made: a course mode workspace a team, linked to the
 * course, everyone invited by address through the ordinary invitation. The
 * roster holds names and addresses, so its rows are deleted as soon as the
 * teams are made; only the invitations remain.
 */

const rosterLock = (courseId: string) => `course-roster:${courseId}`;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Roster rows are read only within their days; older ones are deleted by the course sweep. */
const fresh = (now = new Date()) =>
  gt(courseRoster.createdAt, new Date(now.getTime() - COURSE_ROSTER_DAYS * DAY_MS));

/** The confirmed addresses of everyone who teaches the course. */
async function instructorEmails(db: Executor, courseId: string): Promise<Set<string>> {
  const rows = await db
    .select({ email: users.email })
    .from(courseInstructors)
    .innerJoin(users, eq(users.id, courseInstructors.userId))
    .where(eq(courseInstructors.courseId, courseId));
  return new Set(rows.map((row) => row.email.toLowerCase()));
}

/** The proposal waiting to be made into teams, if any. */
export async function proposalOf(db: Executor, courseId: string) {
  const [course] = await db
    .select({ min: courses.formMin, max: courses.formMax })
    .from(courses)
    .where(eq(courses.id, courseId));
  const rows = await db
    .select({
      id: courseRoster.id,
      line: courseRoster.line,
      name: courseRoster.name,
      email: courseRoster.email,
      skills: courseRoster.skills,
      free: courseRoster.free,
      team: courseRoster.team,
    })
    .from(courseRoster)
    .where(and(eq(courseRoster.courseId, courseId), fresh()))
    .orderBy(asc(courseRoster.team), asc(courseRoster.line));
  if (rows.length === 0 || course?.min == null || course.max == null) return null;
  const teams: string[][] = [];
  for (const row of rows) {
    teams[row.team] = [...(teams[row.team] ?? []), row.id];
  }
  return {
    min: course.min,
    max: course.max,
    people: [...rows].sort((a, b) => a.line - b.line).map(({ team: _team, ...person }) => person),
    teams: teams.filter((team) => team.length > 0),
  };
}

/** Delete the roster, and the sizes asked for with it. */
export async function discardRoster(tx: Tx, courseId: string) {
  await tx.delete(courseRoster).where(eq(courseRoster.courseId, courseId));
  await tx.update(courses).set({ formMin: null, formMax: null }).where(eq(courses.id, courseId));
}

/**
 * Read a roster and propose teams. With any bad line, or no way to form
 * teams within the sizes, nothing is kept (any earlier roster stays);
 * otherwise this roster and its proposal replace any before it.
 */
export async function proposeTeams(
  tx: Tx,
  courseId: string,
  asked: { csv: string; min: number; max: number },
) {
  const parsed = parseRoster(asked.csv);
  // A student's place is never one of the course's own instructors'.
  const teaching = await instructorEmails(tx, courseId);
  const problems: RosterProblem[] = [
    ...parsed.problems,
    ...parsed.people
      .filter((person) => teaching.has(person.email))
      .map((person) => ({ line: person.line, problem: 'instructor_email' as const })),
  ].sort((a, b) => a.line - b.line);
  const answer = { problems, ignored: parsed.ignored };
  if (problems.length > 0) return { ...answer, proposal: null, unformed: null };
  // The forming is given ids and nothing else of a person but skills and free hours.
  const formed = formTeams(
    parsed.people.map((person, at) => ({
      id: String(at),
      skills: person.skills,
      free: person.free,
    })),
    { min: asked.min, max: asked.max },
  );
  if (!formed.ok) return { ...answer, proposal: null, unformed: formed.reason };
  const teamOf = new Map<string, number>();
  for (const [team, members] of formed.teams.entries()) {
    for (const at of members) teamOf.set(at, team);
  }
  await holdLock(tx, rosterLock(courseId));
  await discardRoster(tx, courseId);
  await tx.insert(courseRoster).values(
    parsed.people.map((person, at) => ({
      courseId,
      line: person.line,
      name: person.name,
      email: person.email,
      skills: person.skills,
      free: person.free,
      team: teamOf.get(String(at))!,
    })),
  );
  await tx
    .update(courses)
    .set({ formMin: asked.min, formMax: asked.max })
    .where(eq(courses.id, courseId));
  return { ...answer, proposal: await proposalOf(tx, courseId), unformed: null };
}

type Arranged = { name: string; people: string[] };

/** The roster's people by id, refused unless the teams hold each exactly once. */
async function rosterFor(tx: Tx, courseId: string, teams: readonly Arranged[]) {
  const rows = await tx
    .select({ id: courseRoster.id, email: courseRoster.email })
    .from(courseRoster)
    .where(and(eq(courseRoster.courseId, courseId), fresh()));
  if (rows.length === 0)
    throw ApiError.conflict('There is no roster to make teams from', 'no_roster');
  const placed = teams.flatMap((team) => team.people);
  const known = new Map(rows.map((row) => [row.id, row.email]));
  if (
    placed.length !== rows.length ||
    new Set(placed).size !== placed.length ||
    placed.some((id) => !known.has(id))
  ) {
    throw ApiError.badRequest(
      'Every person on the roster must be in exactly one team',
      'teams_mismatch',
    );
  }
  return known;
}

/**
 * Make the teams as arranged: a course mode workspace each, with nobody in
 * it until its first student joins, linked to the course, each person
 * invited by address with the invitation standing on the course. Only by
 * someone who still teaches the course, read again under its lock, within
 * the limits on sending (`sends.ts`), and for the number of invitations
 * they were shown. Then the roster goes. All in the caller's transaction.
 */
export async function createTeams(
  tx: Tx,
  actor: AuditActor & { id: string },
  asked: {
    courseId: string;
    teams: readonly Arranged[];
    timeZone?: string;
    confirmInvitations: number;
    invitesPerDay: number;
  },
) {
  const { courseId, teams } = asked;
  const now = new Date();
  await holdLock(tx, rosterLock(courseId));
  await holdLock(tx, `course:${courseId}`);
  await instructorOf(tx, courseId, actor.id);
  const emails = await rosterFor(tx, courseId, teams);
  if (asked.confirmInvitations !== emails.size) {
    throw ApiError.badRequest(
      `This sends ${emails.size} invitations; confirm that number to send them`,
      'confirm_mismatch',
    );
  }
  const teaching = await instructorEmails(tx, courseId);
  if ([...emails.values()].some((email) => teaching.has(email))) {
    throw ApiError.badRequest(
      'The roster has the address of someone who teaches this course',
      'instructor_email',
    );
  }
  await assertMayMakeTeams(tx, {
    userId: actor.id,
    courseId,
    people: emails.size,
    teams: teams.length,
    now,
  });
  await assertCourseRoom(tx, courseId, teams.length);
  const placed = teams.flatMap((team) => team.people.map((id) => emails.get(id)!));
  const mailAt = await planMail(
    tx,
    { courseId, senderId: actor.id, emails: placed, perDay: asked.invitesPerDay },
    now,
  );
  const zone = (asked.timeZone && canonicalZone(asked.timeZone)) || 'UTC';
  for (const team of teams) {
    const made = await insertWorkspace(tx, actor, actor.id, { name: team.name, owner: false });
    await setCourseMode(tx, actor, made.id, { on: true, zone });
    await tx.insert(courseTeams).values({
      courseId,
      workspaceId: made.id,
      state: 'linked',
      requestedBy: actor.id,
      linkedAt: now,
      made: true,
    });
    for (const id of team.people) {
      const email = emails.get(id)!;
      await sendAddressInvitation(tx, actor, {
        workspaceId: made.id,
        email,
        role: 'MEMBER',
        workspaceName: made.name,
        course: { id: courseId, mailAt: mailAt.get(email) ?? null },
      });
    }
  }
  await tx.update(courses).set({ teamsMadeAt: now }).where(eq(courses.id, courseId));
  await discardRoster(tx, courseId);
}

/** Room on the course for this many more teams. */
async function assertCourseRoom(tx: Tx, courseId: string, more: number) {
  const [existing] = await tx
    .select({ n: count() })
    .from(courseTeams)
    .where(eq(courseTeams.courseId, courseId));
  if ((existing?.n ?? 0) + more > COURSE_TEAMS_MAX) {
    throw ApiError.conflict(`A course has ${COURSE_TEAMS_MAX} teams at most`, 'too_many_teams');
  }
}
