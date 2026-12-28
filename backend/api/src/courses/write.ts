import {
  type AuditActor,
  courseInstructors,
  courses,
  courseTeams,
  holdLock,
  removeWorkspace,
  type Tx,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { COURSE_LINK_REQUESTS_MAX, COURSE_TEAMS_MAX, COURSES_PER_PERSON_MAX } from '@robis/shared';
import { and, asc, count, eq, isNull, ne, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { recordLink } from './link.ts';
import { instructorOf, mayTeach } from './store.ts';

/**
 * A course's writes: making one, its instructors, and the teams asked to
 * join. A course is in no workspace, so nothing here writes a team's
 * trail except where a team itself changes (`link.ts`).
 */

export const courseLock = (courseId: string) => `course:${courseId}`;

/**
 * The course's lock, then the asker's place on it read again under it: a
 * check made before the lock could be stale by the time anything is
 * written (removed meanwhile, or no longer its owner).
 */
export async function lockAs(
  tx: Tx,
  courseId: string,
  userId: string,
  need: 'owner' | 'instructor' = 'instructor',
) {
  await holdLock(tx, courseLock(courseId));
  const role = await instructorOf(tx, courseId, userId);
  if (need === 'owner' && role !== 'owner') {
    throw ApiError.forbidden('Only the course’s owner does that');
  }
  return role;
}

/** Make a course, with its maker as owner. */
export async function createCourse(
  tx: Tx,
  userId: string,
  input: { name: string; term: string; code?: string | null },
) {
  await holdLock(tx, `courses-of:${userId}`);
  if (!(await mayTeach(tx, userId))) {
    throw ApiError.forbidden('Confirm your email address before making a course');
  }
  const [taught] = await tx
    .select({ n: count() })
    .from(courseInstructors)
    .where(eq(courseInstructors.userId, userId));
  if ((taught?.n ?? 0) >= COURSES_PER_PERSON_MAX) {
    throw ApiError.conflict(
      `You teach ${COURSES_PER_PERSON_MAX} courses already; delete one first`,
      'too_many_courses',
    );
  }
  const [course] = await tx
    .insert(courses)
    .values({ name: input.name, term: input.term, code: input.code ?? null, createdBy: userId })
    .returning({ id: courses.id });
  await tx.insert(courseInstructors).values({ courseId: course!.id, userId, role: 'owner' });
  return course!.id;
}

/**
 * Someone stops teaching a course: removed by its owner, or leaving. An
 * owner who leaves hands the course to whoever has taught it longest; the
 * last to leave deletes it, its teams staying as they are except those it
 * made that nobody ever joined.
 */
export async function removeInstructor(
  tx: Tx,
  asked: { courseId: string; actorId: string; userId: string },
) {
  const { courseId, actorId, userId } = asked;
  const actorRole = await lockAs(tx, courseId, actorId);
  if (userId !== actorId && actorRole !== 'owner') {
    throw ApiError.forbidden('Only the course’s owner removes instructors');
  }
  const [gone] = await tx
    .delete(courseInstructors)
    .where(and(eq(courseInstructors.courseId, courseId), eq(courseInstructors.userId, userId)))
    .returning({ role: courseInstructors.role });
  if (!gone) throw ApiError.notFound('Instructor not found');
  if (gone.role === 'owner') await handOn(tx, courseId);
}

/**
 * Teams this course made that nobody ever joined (one of them, or all):
 * removed, files and waiting invitations with them, before the course's
 * own rows go, which would otherwise leave them pointed at by nothing.
 * Each is read again under its own lock, as a join takes it. A team
 * anyone joined is its people's and stays. The ids removed.
 */
async function removeUnjoined(tx: Tx, courseId: string, workspaceId?: string) {
  const made = and(
    eq(courseTeams.courseId, courseId),
    eq(courseTeams.made, true),
    isNull(courseTeams.joinedAt),
  );
  const candidates = await tx
    .select({ workspaceId: courseTeams.workspaceId })
    .from(courseTeams)
    .where(workspaceId ? and(made, eq(courseTeams.workspaceId, workspaceId)) : made);
  const removed = new Set<string>();
  for (const team of candidates) {
    await holdLock(tx, `course-team-owner:${team.workspaceId}`);
    const [still] = await tx
      .select({ one: sql<number>`1` })
      .from(courseTeams)
      .where(
        and(
          made,
          eq(courseTeams.workspaceId, team.workspaceId),
          sql`not exists (select 1 from ${workspaceMembers}
            where ${workspaceMembers.workspaceId} = ${team.workspaceId})`,
        ),
      )
      .limit(1);
    if (!still) continue;
    await removeWorkspace(tx, team.workspaceId);
    removed.add(team.workspaceId);
  }
  return removed;
}

/** After an owner leaves: the longest serving instructor owns it, or it goes. */
async function handOn(tx: Tx, courseId: string) {
  await holdLock(tx, courseLock(courseId));
  const [heir] = await tx
    .select({ userId: courseInstructors.userId })
    .from(courseInstructors)
    .where(eq(courseInstructors.courseId, courseId))
    .orderBy(asc(courseInstructors.addedAt), asc(courseInstructors.userId))
    .limit(1);
  if (!heir) {
    await removeUnjoined(tx, courseId);
    await tx.delete(courses).where(eq(courses.id, courseId));
    return;
  }
  await tx
    .update(courseInstructors)
    .set({ role: 'owner' })
    .where(
      and(eq(courseInstructors.courseId, courseId), eq(courseInstructors.userId, heir.userId)),
    );
}

/**
 * Someone leaving Robis stops teaching every course: each they owned
 * passes on or, with nobody left, goes. Run inside account deletion.
 */
export async function forgetInstructor(tx: Tx, userId: string) {
  const left = await tx
    .delete(courseInstructors)
    .where(eq(courseInstructors.userId, userId))
    .returning({ courseId: courseInstructors.courseId, role: courseInstructors.role });
  for (const course of left) {
    if (course.role === 'owner') await handOn(tx, course.courseId);
  }
}

/**
 * Ask a team to join: kept only for a course mode workspace on no other
 * course, with room on the course and fewer than five requests waiting on
 * the team, and answered the same either way, so the asking says nothing
 * of what the address names. Asked again, the request stands as it was.
 */
export async function askTeam(
  tx: Tx,
  asked: { courseId: string; workspaceId: string; requestedBy: string },
) {
  const { courseId, workspaceId, requestedBy } = asked;
  await lockAs(tx, courseId, requestedBy);
  await holdLock(tx, `course-link:${workspaceId}`);
  const [team] = await tx
    .select({ courseMode: workspaces.courseMode })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  if (!team?.courseMode) return;
  const [elsewhere] = await tx
    .select({ courseId: courseTeams.courseId })
    .from(courseTeams)
    .where(
      and(
        eq(courseTeams.workspaceId, workspaceId),
        eq(courseTeams.state, 'linked'),
        ne(courseTeams.courseId, courseId),
      ),
    );
  if (elsewhere) return;
  const [[teams], [waiting]] = await Promise.all([
    tx.select({ n: count() }).from(courseTeams).where(eq(courseTeams.courseId, courseId)),
    tx
      .select({ n: count() })
      .from(courseTeams)
      .where(and(eq(courseTeams.workspaceId, workspaceId), eq(courseTeams.state, 'requested'))),
  ]);
  if ((teams?.n ?? 0) >= COURSE_TEAMS_MAX) return;
  if ((waiting?.n ?? 0) >= COURSE_LINK_REQUESTS_MAX) return;
  await tx
    .insert(courseTeams)
    .values({ courseId, workspaceId, requestedBy, state: 'requested' })
    .onConflictDoNothing();
}

/**
 * Take a team off a course, or withdraw the request; the team stays as it
 * is, unless the course made it and nobody ever joined it, when it goes.
 */
export async function removeTeam(
  tx: Tx,
  asked: { courseId: string; workspaceId: string; actorId: string },
) {
  const { courseId, workspaceId, actorId } = asked;
  await lockAs(tx, courseId, actorId);
  const course = await courseName(tx, courseId);
  if ((await removeUnjoined(tx, courseId, workspaceId)).size > 0) {
    return { state: 'linked' as const, removed: true, course };
  }
  const [gone] = await tx
    .delete(courseTeams)
    .where(and(eq(courseTeams.courseId, courseId), eq(courseTeams.workspaceId, workspaceId)))
    .returning({ state: courseTeams.state });
  if (!gone) throw ApiError.notFound('Team not found');
  return { state: gone.state, removed: false, course };
}

async function courseName(tx: Tx, courseId: string) {
  const [course] = await tx
    .select({ name: courses.name })
    .from(courses)
    .where(eq(courses.id, courseId));
  return course?.name ?? '';
}

/**
 * Delete a course: its instructors, its requests and any roster go with
 * it, and so do the teams it made that nobody ever joined. Each other
 * linked team, which stays as it is, sees in its activity that it is on
 * the course no more.
 */
export async function deleteCourse(tx: Tx, actor: AuditActor & { id: string }, courseId: string) {
  await lockAs(tx, courseId, actor.id, 'owner');
  const name = await courseName(tx, courseId);
  await removeUnjoined(tx, courseId);
  const linked = await tx
    .select({ workspaceId: courseTeams.workspaceId })
    .from(courseTeams)
    .where(and(eq(courseTeams.courseId, courseId), eq(courseTeams.state, 'linked')));
  await tx.delete(courses).where(eq(courses.id, courseId));
  for (const team of linked) {
    await recordLink(tx, actor, team.workspaceId, 'course.unlinked', name);
  }
}

/**
 * Delete a team the course made that nobody ever joined (its owner): the
 * workspace and its waiting invitations. A team anyone joined is theirs,
 * and only leaves the course.
 */
export async function deleteMadeTeam(
  tx: Tx,
  asked: { courseId: string; workspaceId: string; actorId: string },
) {
  const { courseId, workspaceId, actorId } = asked;
  await lockAs(tx, courseId, actorId, 'owner');
  const [team] = await tx
    .select({ made: courseTeams.made })
    .from(courseTeams)
    .where(
      and(
        eq(courseTeams.courseId, courseId),
        eq(courseTeams.workspaceId, workspaceId),
        eq(courseTeams.state, 'linked'),
      ),
    );
  if (!team?.made) throw ApiError.notFound('Team not found');
  if ((await removeUnjoined(tx, courseId, workspaceId)).size === 0) {
    throw ApiError.conflict(
      'Someone has joined this team; take it off the course instead',
      'joined',
    );
  }
}
