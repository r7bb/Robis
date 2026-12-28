import {
  courseInstructorInvitations,
  courseInstructors,
  courses,
  courseTeams,
  type Executor,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { COURSE_INVITATION_DAYS, type CourseRole } from '@robis/shared';
import { and, asc, count, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import { ApiError } from '../errors.ts';
import { currentUser } from '../plugins/authz.ts';
import { mailCounts } from './sends.ts';

/**
 * A course above team workspaces, read for its routes. A course is in no
 * workspace, so every read here is kept to the course's own instructors:
 * `instructorOf` first, and a 404 for anyone else, as if there were none.
 */

/**
 * The person asking, if they may take part in courses at all: signed in
 * themselves, never an agent or with a token (a token's reads could be
 * scripted where nobody sees, as with the observer).
 */
export function personAsking(request: FastifyRequest) {
  const user = currentUser(request);
  if (user.kind !== 'human' || request.agentToken) {
    throw ApiError.forbidden('An agent never teaches a course');
  }
  if (request.personalToken) throw ApiError.forbidden('Courses are used in Robis, not by token');
  return user;
}

/** Whether this account may make a course or be added to one: a person, confirmed, not a sandbox. */
export async function mayTeach(db: Executor, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ kind: users.kind, verified: users.emailVerifiedAt, sandbox: users.sandboxUntil })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)));
  return Boolean(row && row.kind === 'human' && row.verified && !row.sandbox);
}

/** The reader's place on a course, or a 404 when they have none. */
export async function instructorOf(
  db: Executor,
  courseId: string,
  userId: string,
): Promise<CourseRole> {
  const [row] = await db
    .select({ role: courseInstructors.role })
    .from(courseInstructors)
    .where(and(eq(courseInstructors.courseId, courseId), eq(courseInstructors.userId, userId)));
  if (!row) throw ApiError.notFound('Course not found');
  return row.role;
}

/** The courses someone teaches, newest first, with how many teams each has. */
export async function coursesOf(db: Executor, userId: string) {
  const rows = await db
    .select({
      id: courses.id,
      name: courses.name,
      term: courses.term,
      code: courses.code,
      role: courseInstructors.role,
      createdAt: courses.createdAt,
    })
    .from(courseInstructors)
    .innerJoin(courses, eq(courses.id, courseInstructors.courseId))
    .where(eq(courseInstructors.userId, userId))
    .orderBy(asc(courses.createdAt));
  if (rows.length === 0) return [];
  const linked = await db
    .select({ courseId: courseTeams.courseId, teams: count() })
    .from(courseTeams)
    .where(
      and(
        inArray(
          courseTeams.courseId,
          rows.map((row) => row.id),
        ),
        eq(courseTeams.state, 'linked'),
      ),
    )
    .groupBy(courseTeams.courseId);
  const teamsOf = new Map(linked.map((row) => [row.courseId, row.teams]));
  return rows
    .reverse()
    .map(({ createdAt: _made, ...row }) => ({ ...row, teams: teamsOf.get(row.id) ?? 0 }));
}

/** Who teaches a course, owner first, then by name. */
export async function instructorsOf(db: Executor, courseIds: readonly string[]) {
  if (courseIds.length === 0) return [];
  return db
    .select({
      courseId: courseInstructors.courseId,
      userId: users.id,
      name: users.name,
      role: courseInstructors.role,
      addedAt: courseInstructors.addedAt,
    })
    .from(courseInstructors)
    .innerJoin(users, eq(users.id, courseInstructors.userId))
    .where(inArray(courseInstructors.courseId, [...courseIds]))
    .orderBy(desc(sql`${courseInstructors.role} = 'owner'`), asc(users.name), asc(users.id));
}

/** A course as its instructors see it: who teaches it, its teams, and the teams asked. */
export async function courseDetail(db: Executor, courseId: string, role: CourseRole) {
  const [course] = await db
    .select({ id: courses.id, name: courses.name, term: courses.term, code: courses.code })
    .from(courses)
    .where(eq(courses.id, courseId));
  if (!course) throw ApiError.notFound('Course not found');
  const [instructors, teams] = await Promise.all([
    instructorsOf(db, [courseId]),
    db
      .select({
        workspaceId: courseTeams.workspaceId,
        state: courseTeams.state,
        requestedAt: courseTeams.requestedAt,
        linkedAt: courseTeams.linkedAt,
        name: workspaces.name,
        courseMode: workspaces.courseMode,
        made: courseTeams.made,
        // Nobody ever joined: only such a made team may be deleted.
        empty: sql<boolean>`${courseTeams.joinedAt} is null and not exists (select 1 from ${workspaceMembers}
          where ${workspaceMembers.workspaceId} = ${courseTeams.workspaceId})`,
      })
      .from(courseTeams)
      .innerJoin(workspaces, eq(workspaces.id, courseTeams.workspaceId))
      .where(eq(courseTeams.courseId, courseId))
      .orderBy(asc(workspaces.name), asc(courseTeams.workspaceId)),
  ]);
  const [invited, mail] = await Promise.all([invitedTo(db, courseId), mailCounts(db, courseId)]);
  return {
    course: { ...course, role },
    instructors: instructors.map(({ userId, name, role: theirs }) => ({
      userId,
      name,
      role: theirs,
    })),
    teams: teams.flatMap((team) =>
      team.state === 'linked' && team.linkedAt
        ? [
            {
              workspaceId: team.workspaceId,
              name: team.name,
              linkedAt: team.linkedAt,
              courseMode: team.courseMode,
              made: team.made,
              empty: team.empty,
            },
          ]
        : [],
    ),
    // The address the instructor asked about, never the team's name: that
    // is the team's to give, by saying yes.
    asked: teams
      .filter((team) => team.state === 'requested')
      .map(({ workspaceId, requestedAt }) => ({ workspaceId, requestedAt })),
    invited,
    mail,
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** People asked to teach a course and not answered, within their days, for its instructors. */
async function invitedTo(db: Executor, courseId: string) {
  return db
    .select({
      id: courseInstructorInvitations.id,
      email: courseInstructorInvitations.email,
      invitedAt: courseInstructorInvitations.createdAt,
    })
    .from(courseInstructorInvitations)
    .where(
      and(
        eq(courseInstructorInvitations.courseId, courseId),
        gt(
          courseInstructorInvitations.createdAt,
          new Date(Date.now() - COURSE_INVITATION_DAYS * DAY_MS),
        ),
      ),
    )
    .orderBy(asc(courseInstructorInvitations.createdAt));
}

/**
 * The team an instructor reads as its observer: linked to this course and
 * in course mode. Not linked reads as not found; course mode off, as the
 * team having stopped sharing, a 403.
 */
export async function assertReadableTeam(db: Executor, courseId: string, workspaceId: string) {
  const [team] = await db
    .select({ courseMode: workspaces.courseMode })
    .from(courseTeams)
    .innerJoin(workspaces, eq(workspaces.id, courseTeams.workspaceId))
    .where(
      and(
        eq(courseTeams.courseId, courseId),
        eq(courseTeams.workspaceId, workspaceId),
        eq(courseTeams.state, 'linked'),
      ),
    );
  if (!team) throw ApiError.notFound('Team not found');
  if (!team.courseMode) {
    throw new ApiError(403, 'course_off', 'This team has turned course mode off');
  }
}
