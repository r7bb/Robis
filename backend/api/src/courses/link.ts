import {
  type AuditActor,
  courses,
  courseTeams,
  type Executor,
  holdLock,
  recordAudit,
  type Tx,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import type { TeamHealth } from '@robis/shared';
import { and, asc, desc, eq } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { teamHealth } from './health.ts';
import { instructorsOf } from './store.ts';

/**
 * A course as a team sees it, and the team's own say: the course it is
 * linked to and who teaches it, for everyone in the team; the courses
 * asking it to join, for its owners, who say yes or no; and leaving. Every
 * change is in the team's own activity.
 */

/** The team's course and the courses asking it, as the reader may see them. */
export async function linkView(db: Executor, workspaceId: string, isOwner: boolean) {
  const rows = await db
    .select({
      id: courses.id,
      name: courses.name,
      term: courses.term,
      code: courses.code,
      state: courseTeams.state,
      requestedAt: courseTeams.requestedAt,
      linkedAt: courseTeams.linkedAt,
    })
    .from(courseTeams)
    .innerJoin(courses, eq(courses.id, courseTeams.courseId))
    .where(eq(courseTeams.workspaceId, workspaceId))
    .orderBy(desc(courseTeams.requestedAt));
  const linked = rows.find((row) => row.state === 'linked');
  const asking = isOwner ? rows.filter((row) => row.state === 'requested') : [];
  const shown = [...(linked ? [linked] : []), ...asking];
  const [teaching, health, teamOwner] = await Promise.all([
    instructorsOf(
      db,
      shown.map((row) => row.id),
    ),
    // What the course's instructors see of the team, shown to the team too.
    linked ? teamHealth(db, [workspaceId]) : new Map<string, TeamHealth>(),
    linked ? ownerOf(db, workspaceId) : null,
  ]);
  const teachersOf = (courseId: string) =>
    teaching
      .filter((person) => person.courseId === courseId)
      .map(({ userId, name }) => ({ userId, name }));
  const plain = (row: (typeof rows)[number]) => ({
    id: row.id,
    name: row.name,
    term: row.term,
    code: row.code,
    instructors: teachersOf(row.id),
  });
  return {
    course: linked?.linkedAt
      ? {
          ...plain(linked),
          linkedAt: linked.linkedAt,
          health: health.get(workspaceId) ?? null,
          owner: teamOwner,
        }
      : null,
    requests: asking.map((row) => ({ ...plain(row), requestedAt: row.requestedAt })),
    mayAnswer: isOwner,
  };
}

/**
 * The team's owner (the first, with several), by name: on a team a course
 * made, whoever joined first, and everyone in it should know who that is.
 */
async function ownerOf(db: Executor, workspaceId: string) {
  const [row] = await db
    .select({ name: users.name })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.role, 'OWNER')))
    .orderBy(asc(workspaceMembers.createdAt), asc(workspaceMembers.userId))
    .limit(1);
  return row ? { name: row.name } : null;
}

/**
 * An owner's answer to a course asking. Yes needs course mode on and the
 * team on no other course; no forgets the request. Either is in the trail.
 */
export async function answerRequest(
  tx: Tx,
  actor: AuditActor,
  asked: { workspaceId: string; courseId: string; accept: boolean },
) {
  const { workspaceId, courseId, accept } = asked;
  await holdLock(tx, `course-link:${workspaceId}`);
  const [request] = await tx
    .select({ name: courses.name })
    .from(courseTeams)
    .innerJoin(courses, eq(courses.id, courseTeams.courseId))
    .where(
      and(
        eq(courseTeams.workspaceId, workspaceId),
        eq(courseTeams.courseId, courseId),
        eq(courseTeams.state, 'requested'),
      ),
    );
  if (!request) throw ApiError.notFound('No course asked this team to join');
  if (!accept) {
    await tx
      .delete(courseTeams)
      .where(and(eq(courseTeams.workspaceId, workspaceId), eq(courseTeams.courseId, courseId)));
    await recordLink(tx, actor, workspaceId, 'course.request_declined', request.name);
    return;
  }
  const [team] = await tx
    .select({ courseMode: workspaces.courseMode })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  if (!team?.courseMode) throw ApiError.conflict('Turn on course mode first', 'course_off');
  const [linked] = await tx
    .select({ courseId: courseTeams.courseId })
    .from(courseTeams)
    .where(and(eq(courseTeams.workspaceId, workspaceId), eq(courseTeams.state, 'linked')));
  if (linked) {
    throw ApiError.conflict('This team is on a course already; leave it first', 'on_a_course');
  }
  await tx
    .update(courseTeams)
    .set({ state: 'linked', linkedAt: new Date() })
    .where(and(eq(courseTeams.workspaceId, workspaceId), eq(courseTeams.courseId, courseId)));
  await recordLink(tx, actor, workspaceId, 'course.linked', request.name);
}

/** An owner takes the team off its course; its instructors stop reading at once. */
export async function leaveCourse(tx: Tx, actor: AuditActor, workspaceId: string) {
  await holdLock(tx, `course-link:${workspaceId}`);
  const [left] = await tx
    .delete(courseTeams)
    .where(and(eq(courseTeams.workspaceId, workspaceId), eq(courseTeams.state, 'linked')))
    .returning({ courseId: courseTeams.courseId });
  if (!left) throw ApiError.notFound('This team is on no course');
  const [course] = await tx
    .select({ name: courses.name })
    .from(courses)
    .where(eq(courses.id, left.courseId));
  await recordLink(tx, actor, workspaceId, 'course.unlinked', course?.name ?? '');
}

/**
 * Course mode turned off: the team leaves its course, and any course
 * asking it forgets the asking, so joining again needs the team's yes
 * again, as everyone's own yes to course mode is needed again.
 */
export async function leaveOnCourseOff(tx: Tx, actor: AuditActor, workspaceId: string) {
  await holdLock(tx, `course-link:${workspaceId}`);
  const gone = await tx
    .delete(courseTeams)
    .where(eq(courseTeams.workspaceId, workspaceId))
    .returning({ courseId: courseTeams.courseId, state: courseTeams.state });
  const left = gone.find((row) => row.state === 'linked');
  if (!left) return;
  const [course] = await tx
    .select({ name: courses.name })
    .from(courses)
    .where(eq(courses.id, left.courseId));
  await recordLink(tx, actor, workspaceId, 'course.unlinked', course?.name ?? '');
}

/** A change to the team's course, in its own trail, naming the course. */
export async function recordLink(
  tx: Tx,
  actor: AuditActor,
  workspaceId: string,
  eventType: 'course.linked' | 'course.unlinked' | 'course.request_declined',
  course: string,
) {
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType,
    payload: { course },
  });
}
