import {
  courseConsents,
  courseInstructors,
  courses,
  courseTeams,
  holdLock,
  removeWorkspace,
  type Tx,
  workspaceMembers,
} from '@robis/database';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';

/**
 * Courses are no longer in the app, but their tables are kept with the rows
 * made while they were (`schema.ts`). Someone leaving Robis still takes
 * their own rows in them along: their answers to course mode, and their
 * place teaching any course. Nothing else here reads or writes a course.
 */

/** The same lock name the course code took, so an old row is never half handed on. */
const courseLock = (courseId: string) => `course:${courseId}`;

/**
 * Teams a course made that nobody ever joined: removed, files and all,
 * before the course's own row goes, which would otherwise leave them
 * pointed at by nothing. A team anyone joined is its people's and stays.
 */
async function removeUnjoined(tx: Tx, courseId: string) {
  const made = and(
    eq(courseTeams.courseId, courseId),
    eq(courseTeams.made, true),
    isNull(courseTeams.joinedAt),
  );
  const candidates = await tx
    .select({ workspaceId: courseTeams.workspaceId })
    .from(courseTeams)
    .where(made);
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
    if (still) await removeWorkspace(tx, team.workspaceId);
  }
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
 * Inside account deletion: their answers to course mode go (each says what
 * they agreed to), and they stop teaching every course, each they owned
 * passing to another instructor or, with nobody left, going.
 */
export async function forgetCourseRows(tx: Tx, userId: string) {
  await tx.delete(courseConsents).where(eq(courseConsents.userId, userId));
  const left = await tx
    .delete(courseInstructors)
    .where(eq(courseInstructors.userId, userId))
    .returning({ courseId: courseInstructors.courseId, role: courseInstructors.role });
  for (const course of left) {
    if (course.role === 'owner') await handOn(tx, course.courseId);
  }
}
