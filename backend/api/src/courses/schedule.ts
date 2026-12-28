import {
  type AuditActor,
  courseScheduleAdds,
  courseSchedules,
  courses,
  courseTeams,
  type Executor,
  holdLock,
  recordAudit,
  type Tx,
} from '@robis/database';
import {
  type CheckinPlan,
  checkinPlanOf,
  dayIn,
  parseSyllabus,
  type ScheduleEntry,
} from '@robis/shared';
import { and, count, eq } from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/**
 * A course's schedule (item 4.3 of the fourth UI review), the course's
 * side: read, previewed and published by its instructors, and told to
 * each linked team in its own activity. Nothing here writes into a team's
 * work; the team adds the schedule itself (`schedule-add.ts`).
 */

export type PublishedSchedule = {
  version: number;
  publishedAt: Date;
  items: ScheduleEntry[];
  checkins: CheckinPlan | null;
};

/** Today on the server's clock, which places dates written without a year. */
const scheduleToday = () => dayIn(new Date(), 'UTC');

/** The check in rhythm of a schedule's rounds. */
const planOf = (items: readonly ScheduleEntry[]) =>
  checkinPlanOf(items.filter((item) => item.kind === 'checkin').map((item) => item.on));

/** A pasted schedule read for the instructor: items by line, problems, and the rhythm. */
export function previewSchedule(text: string) {
  const { items, problems } = parseSyllabus(text, scheduleToday());
  return { items, problems, checkins: planOf(items) };
}

/** A course's published schedule, or null. The caller has checked who is reading. */
export async function scheduleOf(
  db: Executor,
  courseId: string,
): Promise<PublishedSchedule | null> {
  const [row] = await db
    .select({
      version: courseSchedules.version,
      publishedAt: courseSchedules.publishedAt,
      items: courseSchedules.items,
    })
    .from(courseSchedules)
    .where(eq(courseSchedules.courseId, courseId));
  return row ? { ...row, checkins: planOf(row.items) } : null;
}

/** How many teams are linked to the course, and how many of them added this version. */
export async function teamsAdded(db: Executor, courseId: string, version: number | null) {
  const [linked] = await db
    .select({ n: count() })
    .from(courseTeams)
    .where(and(eq(courseTeams.courseId, courseId), eq(courseTeams.state, 'linked')));
  if (version === null) return { linked: linked?.n ?? 0, added: 0 };
  const [added] = await db
    .select({ n: count() })
    .from(courseScheduleAdds)
    .innerJoin(
      courseTeams,
      and(
        eq(courseTeams.workspaceId, courseScheduleAdds.workspaceId),
        eq(courseTeams.courseId, courseScheduleAdds.courseId),
        eq(courseTeams.state, 'linked'),
      ),
    )
    .where(and(eq(courseScheduleAdds.courseId, courseId), eq(courseScheduleAdds.version, version)));
  return { linked: linked?.n ?? 0, added: added?.n ?? 0 };
}

/** After a publish told the teams, a later one within this long is not told again. */
const TELL_QUIET_MS = 6 * 60 * 60_000;

const sameItems = (a: readonly ScheduleEntry[], b: readonly ScheduleEntry[]) =>
  a.length === b.length &&
  a.every(
    (item, at) => item.on === b[at]?.on && item.kind === b[at]?.kind && item.title === b[at]?.title,
  );

/**
 * Publish a schedule, replacing the one before. Any problem refuses it
 * whole, as a roster with a bad line is. The same items again change
 * nothing (no new version for teams to be offered); otherwise the version
 * counts up and each linked team's activity says so, naming the course,
 * unless it was told of a publish in the last few hours.
 */
export async function publishSchedule(
  tx: Tx,
  actor: AuditActor & { id: string },
  courseId: string,
  text: string,
): Promise<PublishedSchedule> {
  const { items, problems } = parseSyllabus(text, scheduleToday());
  if (problems.length > 0 || items.length === 0) {
    throw ApiError.badRequest(
      items.length === 0 && problems.length === 0
        ? 'Write at least one date and title'
        : 'Some lines could not be read; check the schedule again',
      'bad_schedule',
    );
  }
  const entries: ScheduleEntry[] = items.map(({ on, kind, title }) => ({ on, kind, title }));
  await holdLock(tx, `course-schedule:${courseId}`);
  const before = await scheduleOf(tx, courseId);
  if (before && sameItems(before.items, entries)) return before;
  const version = (before?.version ?? 0) + 1;
  const publishedAt = new Date();
  await tx
    .insert(courseSchedules)
    .values({ courseId, version, items: entries, publishedBy: actor.id, publishedAt })
    .onConflictDoUpdate({
      target: courseSchedules.courseId,
      set: { version, items: entries, publishedBy: actor.id, publishedAt },
    });
  // Each team's trail is kept and cannot be cleared, so a run of quick
  // republishes is told once: the teams still see the newest version.
  const toldLately = before && publishedAt.getTime() - before.publishedAt.getTime() < TELL_QUIET_MS;
  if (!toldLately) await tellTeams(tx, actor, courseId, { version, items: entries.length });
  return { version, publishedAt, items: entries, checkins: planOf(entries) };
}

/** Each linked team's activity: its course published a schedule, by the course's name. */
async function tellTeams(
  tx: Tx,
  actor: AuditActor,
  courseId: string,
  published: { version: number; items: number },
) {
  const teams = await tx
    .select({ workspaceId: courseTeams.workspaceId, course: courses.name })
    .from(courseTeams)
    .innerJoin(courses, eq(courses.id, courseTeams.courseId))
    .where(and(eq(courseTeams.courseId, courseId), eq(courseTeams.state, 'linked')))
    .orderBy(courseTeams.workspaceId);
  for (const team of teams) {
    await recordAudit(tx, actor, {
      workspaceId: team.workspaceId,
      entityType: 'workspace',
      entityId: team.workspaceId,
      eventType: 'course.schedule_published',
      payload: { course: team.course, ...published },
    });
  }
}
