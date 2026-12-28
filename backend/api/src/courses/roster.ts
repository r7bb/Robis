import {
  type AuditActor,
  courseRoster,
  courses,
  courseTeams,
  type Executor,
  holdLock,
  type Tx,
} from '@robis/database';
import { COURSE_TEAMS_MAX, canonicalZone, formTeams, parseRoster } from '@robis/shared';
import { asc, count, eq } from 'drizzle-orm';
import { setCourseMode } from '../course/write.ts';
import { ApiError } from '../errors.ts';
import { sendAddressInvitation } from '../routes/invitation-helpers.ts';
import { insertWorkspace } from '../workspaces/create.ts';

/**
 * Forming a course's teams: a roster read, teams proposed from skills and
 * free hours alone (`team-formation.ts`), kept until the instructor makes
 * them, and then made: a course mode workspace a team, linked to the
 * course, everyone invited by address through the ordinary invitation. The
 * roster holds names and addresses, so its rows are deleted as soon as the
 * teams are made; only the invitations remain.
 */

const rosterLock = (courseId: string) => `course-roster:${courseId}`;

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
    .where(eq(courseRoster.courseId, courseId))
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
  const answer = { problems: parsed.problems, ignored: parsed.ignored };
  if (parsed.problems.length > 0) return { ...answer, proposal: null, unformed: null };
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
    .where(eq(courseRoster.courseId, courseId));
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
 * Make the teams as arranged: a course mode workspace each, with no owner
 * until its first student joins, linked to the course, each person invited
 * by address. Then the roster goes. All in the caller's transaction.
 */
export async function createTeams(
  tx: Tx,
  actor: AuditActor & { id: string },
  asked: { courseId: string; teams: readonly Arranged[]; timeZone?: string },
) {
  const { courseId, teams } = asked;
  await holdLock(tx, rosterLock(courseId));
  await holdLock(tx, `course:${courseId}`);
  const emails = await rosterFor(tx, courseId, teams);
  const [existing] = await tx
    .select({ n: count() })
    .from(courseTeams)
    .where(eq(courseTeams.courseId, courseId));
  if ((existing?.n ?? 0) + teams.length > COURSE_TEAMS_MAX) {
    throw ApiError.conflict(`A course has ${COURSE_TEAMS_MAX} teams at most`, 'too_many_teams');
  }
  const zone = (asked.timeZone && canonicalZone(asked.timeZone)) || 'UTC';
  for (const team of teams) {
    const made = await insertWorkspace(tx, actor, actor.id, { name: team.name, owner: false });
    await setCourseMode(tx, actor, made.id, { on: true, zone });
    await tx.insert(courseTeams).values({
      courseId,
      workspaceId: made.id,
      state: 'linked',
      requestedBy: actor.id,
      linkedAt: new Date(),
    });
    for (const id of team.people) {
      await sendAddressInvitation(tx, actor, {
        workspaceId: made.id,
        email: emails.get(id)!,
        role: 'MEMBER',
        workspaceName: made.name,
      });
    }
  }
  await discardRoster(tx, courseId);
}
