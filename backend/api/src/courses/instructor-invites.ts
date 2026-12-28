import {
  courseInstructorInvitations,
  courseInstructors,
  courses,
  type Executor,
  holdLock,
  type Tx,
  users,
} from '@robis/database';
import { COURSE_INSTRUCTORS_MAX, COURSE_INVITATION_DAYS } from '@robis/shared';
import { and, asc, count, eq, gt } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { mayTeach } from './store.ts';
import { courseLock, lockAs } from './write.ts';

/**
 * Asking someone to teach a course: by address, and nothing until they
 * say yes. The asking answers the same whether or not the address has an
 * account; the person sees it on their courses page, matched by the
 * address they have confirmed, and only then becomes an instructor, who
 * reads every team on the course. An invitation lasts 30 days.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const current = () =>
  gt(courseInstructorInvitations.createdAt, new Date(Date.now() - COURSE_INVITATION_DAYS * DAY_MS));

/** Instructors and people asked, together under the cap. */
async function seatsTaken(tx: Tx, courseId: string) {
  const [[teaching], [asked]] = await Promise.all([
    tx
      .select({ n: count() })
      .from(courseInstructors)
      .where(eq(courseInstructors.courseId, courseId)),
    tx
      .select({ n: count() })
      .from(courseInstructorInvitations)
      .where(and(eq(courseInstructorInvitations.courseId, courseId), current())),
  ]);
  return (teaching?.n ?? 0) + (asked?.n ?? 0);
}

/** The course's owner asks an address to teach it with them. */
export async function inviteInstructor(
  tx: Tx,
  asked: { courseId: string; actorId: string; email: string },
) {
  const { courseId, actorId } = asked;
  const email = asked.email.trim().toLowerCase();
  await lockAs(tx, courseId, actorId, 'owner');
  if ((await seatsTaken(tx, courseId)) >= COURSE_INSTRUCTORS_MAX) {
    throw ApiError.conflict(
      `A course has ${COURSE_INSTRUCTORS_MAX} instructors at most, those asked included`,
      'too_many_instructors',
    );
  }
  await tx
    .insert(courseInstructorInvitations)
    .values({ courseId, email, invitedBy: actorId })
    .onConflictDoNothing();
}

/** The course's owner withdraws an invitation to teach it. */
export async function withdrawInstructor(
  tx: Tx,
  asked: { courseId: string; actorId: string; invitationId: string },
) {
  await lockAs(tx, asked.courseId, asked.actorId, 'owner');
  const [gone] = await tx
    .delete(courseInstructorInvitations)
    .where(
      and(
        eq(courseInstructorInvitations.id, asked.invitationId),
        eq(courseInstructorInvitations.courseId, asked.courseId),
      ),
    )
    .returning({ id: courseInstructorInvitations.id });
  if (!gone) throw ApiError.notFound('Invitation not found');
}

/** This person's confirmed address, if they may teach at all. */
async function teachingAddress(db: Executor, userId: string) {
  if (!(await mayTeach(db, userId))) return null;
  const [row] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
  return row?.email.toLowerCase() ?? null;
}

/** Courses asking this person to teach them, by their confirmed address. */
export async function invitationsFor(db: Executor, userId: string) {
  const email = await teachingAddress(db, userId);
  if (!email) return [];
  const rows = await db
    .select({
      id: courseInstructorInvitations.id,
      name: courses.name,
      term: courses.term,
      code: courses.code,
      invitedBy: users.name,
      invitedAt: courseInstructorInvitations.createdAt,
    })
    .from(courseInstructorInvitations)
    .innerJoin(courses, eq(courses.id, courseInstructorInvitations.courseId))
    .leftJoin(users, eq(users.id, courseInstructorInvitations.invitedBy))
    .where(and(eq(courseInstructorInvitations.email, email), current()))
    .orderBy(asc(courseInstructorInvitations.createdAt));
  return rows.map(({ id, name, term, code, invitedBy, invitedAt }) => ({
    id,
    course: { name, term, code },
    invitedBy,
    invitedAt,
  }));
}

/** The invitation, if it is to this address and still stands. */
async function mine(tx: Tx, invitationId: string, email: string) {
  const [row] = await tx
    .select({ courseId: courseInstructorInvitations.courseId })
    .from(courseInstructorInvitations)
    .where(
      and(
        eq(courseInstructorInvitations.id, invitationId),
        eq(courseInstructorInvitations.email, email),
        current(),
      ),
    );
  return row ?? null;
}

/** Yes: the person becomes one of the course's instructors. */
export async function acceptInstructor(tx: Tx, userId: string, invitationId: string) {
  const email = await teachingAddress(tx, userId);
  const found = email ? await mine(tx, invitationId, email) : null;
  if (!found) throw ApiError.notFound('Invitation not found');
  await holdLock(tx, courseLock(found.courseId));
  await tx
    .delete(courseInstructorInvitations)
    .where(eq(courseInstructorInvitations.id, invitationId));
  // Their own seat was counted while they were asked; it is theirs now.
  const [teaching] = await tx
    .select({ n: count() })
    .from(courseInstructors)
    .where(eq(courseInstructors.courseId, found.courseId));
  if ((teaching?.n ?? 0) >= COURSE_INSTRUCTORS_MAX) {
    throw ApiError.conflict(
      `This course has ${COURSE_INSTRUCTORS_MAX} instructors already`,
      'too_many_instructors',
    );
  }
  await tx
    .insert(courseInstructors)
    .values({ courseId: found.courseId, userId, role: 'instructor' })
    .onConflictDoNothing();
  return found.courseId;
}

/** No: the invitation goes. */
export async function declineInstructor(tx: Tx, userId: string, invitationId: string) {
  const email = await teachingAddress(tx, userId);
  const found = email ? await mine(tx, invitationId, email) : null;
  if (!found) throw ApiError.notFound('Invitation not found');
  await tx
    .delete(courseInstructorInvitations)
    .where(eq(courseInstructorInvitations.id, invitationId));
}
