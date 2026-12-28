import {
  type AuditActor,
  courseInstructors,
  courses,
  courseTeams,
  holdLock,
  type Tx,
  users,
  workspaces,
} from '@robis/database';
import {
  COURSE_INSTRUCTORS_MAX,
  COURSE_TEAMS_MAX,
  COURSES_PER_PERSON_MAX,
  type CourseRole,
} from '@robis/shared';
import { and, asc, count, eq, ne, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { recordLink } from './link.ts';
import { mayTeach } from './store.ts';

/**
 * A course's writes: making one, its instructors, and the teams asked to
 * join. A course is in no workspace, so nothing here writes a team's
 * trail except where a team itself changes (`link.ts`).
 */

const courseLock = (courseId: string) => `course:${courseId}`;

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

/** Add a co-instructor by the confirmed address of an account that exists. */
export async function addInstructor(tx: Tx, courseId: string, email: string) {
  await holdLock(tx, courseLock(courseId));
  const [account] = await tx
    .select({ id: users.id })
    .from(users)
    .where(
      and(eq(users.email, email.trim().toLowerCase()), sql`${users.emailVerifiedAt} is not null`),
    )
    .limit(1);
  if (!account || !(await mayTeach(tx, account.id))) {
    throw ApiError.notFound('No account has confirmed that address');
  }
  const [already] = await tx
    .select({ n: count() })
    .from(courseInstructors)
    .where(eq(courseInstructors.courseId, courseId));
  if ((already?.n ?? 0) >= COURSE_INSTRUCTORS_MAX) {
    throw ApiError.conflict(
      `A course has ${COURSE_INSTRUCTORS_MAX} instructors at most`,
      'too_many_instructors',
    );
  }
  await tx
    .insert(courseInstructors)
    .values({ courseId, userId: account.id, role: 'instructor' })
    .onConflictDoNothing();
}

/**
 * Someone stops teaching a course: removed by its owner, or leaving. An
 * owner who leaves hands the course to whoever has taught it longest; the
 * last to leave deletes it, its teams staying as they are.
 */
export async function removeInstructor(
  tx: Tx,
  asked: { courseId: string; actorId: string; actorRole: CourseRole; userId: string },
) {
  const { courseId, actorId, actorRole, userId } = asked;
  await holdLock(tx, courseLock(courseId));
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

/** After an owner leaves: the longest serving instructor owns it, or it goes. */
async function handOn(tx: Tx, courseId: string) {
  const [heir] = await tx
    .select({ userId: courseInstructors.userId })
    .from(courseInstructors)
    .where(eq(courseInstructors.courseId, courseId))
    .orderBy(asc(courseInstructors.addedAt), asc(courseInstructors.userId))
    .limit(1);
  if (!heir) {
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
 * course, and answered the same either way, so the asking says nothing of
 * what the address names. Asked again, the request stands as it was.
 */
export async function askTeam(
  tx: Tx,
  asked: { courseId: string; workspaceId: string; requestedBy: string },
) {
  const { courseId, workspaceId, requestedBy } = asked;
  await holdLock(tx, courseLock(courseId));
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
  const [teams] = await tx
    .select({ n: count() })
    .from(courseTeams)
    .where(eq(courseTeams.courseId, courseId));
  if ((teams?.n ?? 0) >= COURSE_TEAMS_MAX) {
    throw ApiError.conflict(`A course has ${COURSE_TEAMS_MAX} teams at most`, 'too_many_teams');
  }
  await tx
    .insert(courseTeams)
    .values({ courseId, workspaceId, requestedBy, state: 'requested' })
    .onConflictDoNothing();
}

/** Take a team off a course, or withdraw the request; the team stays as it is. */
export async function removeTeam(tx: Tx, courseId: string, workspaceId: string) {
  const [gone] = await tx
    .delete(courseTeams)
    .where(and(eq(courseTeams.courseId, courseId), eq(courseTeams.workspaceId, workspaceId)))
    .returning({ state: courseTeams.state });
  if (!gone) throw ApiError.notFound('Team not found');
  return { state: gone.state, course: await courseName(tx, courseId) };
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
 * it, and each linked team, which stays as it is, sees in its activity
 * that it is on the course no more.
 */
export async function deleteCourse(tx: Tx, actor: AuditActor, courseId: string) {
  await holdLock(tx, courseLock(courseId));
  const name = await courseName(tx, courseId);
  const linked = await tx
    .select({ workspaceId: courseTeams.workspaceId })
    .from(courseTeams)
    .where(and(eq(courseTeams.courseId, courseId), eq(courseTeams.state, 'linked')));
  await tx.delete(courses).where(eq(courses.id, courseId));
  for (const team of linked) {
    await recordLink(tx, actor, team.workspaceId, 'course.unlinked', name);
  }
}
