import {
  courseInstructorInvitations,
  courseInviteSends,
  courseRoster,
  courseTeams,
  type Database,
  enqueue,
  holdLock,
  notifications,
  removeWorkspace,
  scheduleRecurring,
  workspaceInvitations,
  workspaceMembers,
} from '@robis/database';
import { and, eq, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import { invitationNotice } from '../routes/invitation-helpers.ts';

/**
 * What courses left behind, tidied hourly by the API (whose role may
 * remove a workspace), on the same days as while courses were in the app:
 * course invitations and invitations to teach past their 30 days; rosters
 * past 7 days (they hold names and addresses); the record of course
 * invitations sent, after 8 days; and teams a course made that nobody ever
 * joined and nobody is still invited to. Courses themselves are gone, but
 * their tables are kept, so this keeps their personal data from lingering.
 * The job keeps its name, so a pass already queued carries on.
 */

export const COURSE_LEFTOVERS_JOB = 'courses.sweep';
const SWEEP_EVERY_MS = 60 * 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** The record of sends is read for a week at most (the per address limit). */
const SENDS_KEPT_DAYS = 8;
/** Empty teams removed in one pass at most, so one pass stays short. */
const BATCH = 50;

/** Course invitations and invitations to teach lapse after these days. */
const COURSE_INVITATION_DAYS = 30;
/** A roster's names and addresses are kept this long at most. */
const COURSE_ROSTER_DAYS = 7;

const ago = (now: Date, days: number) => new Date(now.getTime() - days * DAY_MS);

/** Course invitations past their days, with the inbox notices that announced them. */
async function expireInvitations(db: Database, now: Date) {
  await db.transaction(async (tx) => {
    const gone = await tx
      .delete(workspaceInvitations)
      .where(
        and(
          isNotNull(workspaceInvitations.courseId),
          lt(workspaceInvitations.createdAt, ago(now, COURSE_INVITATION_DAYS)),
        ),
      )
      .returning({ id: workspaceInvitations.id });
    if (gone.length > 0) {
      await tx.delete(notifications).where(
        inArray(
          notifications.dedupeKey,
          gone.map((row) => invitationNotice(row.id)),
        ),
      );
    }
    await tx
      .delete(courseInstructorInvitations)
      .where(lt(courseInstructorInvitations.createdAt, ago(now, COURSE_INVITATION_DAYS)));
  });
}

/**
 * Teams a course made that nobody ever joined and nobody is invited to:
 * removed, files and all. A team someone joined is never removed, even
 * once everyone has left it.
 */
async function removeEmptyTeams(db: Database) {
  const empty = await db
    .select({ workspaceId: courseTeams.workspaceId })
    .from(courseTeams)
    .where(
      and(
        eq(courseTeams.made, true),
        isNull(courseTeams.joinedAt),
        sql`not exists (select 1 from ${workspaceMembers}
          where ${workspaceMembers.workspaceId} = ${courseTeams}.workspace_id)`,
        sql`not exists (select 1 from ${workspaceInvitations}
          where ${workspaceInvitations.workspaceId} = ${courseTeams}.workspace_id)`,
      ),
    )
    .limit(BATCH);
  for (const { workspaceId } of empty) {
    await db.transaction(async (tx) => {
      // Looked at again under the team's own lock: someone may be joining now.
      await holdLock(tx, `course-team-owner:${workspaceId}`);
      const [still] = await tx
        .select({ one: sql<number>`1` })
        .from(courseTeams)
        .where(
          and(
            eq(courseTeams.workspaceId, workspaceId),
            eq(courseTeams.made, true),
            isNull(courseTeams.joinedAt),
            sql`not exists (select 1 from ${workspaceMembers}
              where ${workspaceMembers.workspaceId} = ${workspaceId})`,
            sql`not exists (select 1 from ${workspaceInvitations}
              where ${workspaceInvitations.workspaceId} = ${workspaceId})`,
          ),
        )
        .limit(1);
      if (still) await removeWorkspace(tx, workspaceId);
    });
  }
  return empty.length;
}

/** One pass of the sweep. */
export async function sweepCourseLeftovers(db: Database, now = new Date()) {
  await expireInvitations(db, now);
  await db.delete(courseRoster).where(lt(courseRoster.createdAt, ago(now, COURSE_ROSTER_DAYS)));
  const today = now.toISOString().slice(0, 10);
  await db
    .delete(courseInviteSends)
    .where(
      and(
        lt(courseInviteSends.createdAt, ago(now, SENDS_KEPT_DAYS)),
        or(isNull(courseInviteSends.mailOn), lt(courseInviteSends.mailOn, today)),
      ),
    );
  return { removedTeams: await removeEmptyTeams(db) };
}

type Log = {
  error: (fields: object, message: string) => void;
  info: (fields: object, message: string) => void;
};

/**
 * The sweep's handler, then the next pass queued. A failed pass is
 * logged, not thrown: a retried job would queue a second next pass.
 */
export function courseLeftoversHandler(db: Database, log: Log) {
  return async () => {
    try {
      const { removedTeams } = await sweepCourseLeftovers(db);
      if (removedTeams > 0) log.info({ removedTeams }, 'courses: removed teams nobody joined');
    } catch (error) {
      log.error({ err: error }, 'courses: a sweep failed; trying again at the next');
    }
    await enqueue(db, COURSE_LEFTOVERS_JOB, {}, { delayMs: SWEEP_EVERY_MS });
  };
}

/** One chain of passes, however often the API restarts. */
export async function scheduleCourseLeftovers(db: Database) {
  await scheduleRecurring(db, [{ kind: COURSE_LEFTOVERS_JOB, delayMs: SWEEP_EVERY_MS }]);
}
