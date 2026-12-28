import {
  type AuditActor,
  courseScheduleAdds,
  courses,
  courseTeams,
  type Executor,
  holdLock,
  milestones,
  recordAudit,
  type Tx,
  workspaces,
} from '@robis/database';
import {
  type CheckinPlan,
  canonicalZone,
  MILESTONES_PER_BOARD,
  milestoneMatchKey,
  type ScheduleChange,
  type ScheduleEntry,
  scheduleChanges,
} from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { loadProject } from '../routes/projects.ts';
import { type PublishedSchedule, scheduleOf } from './schedule.ts';

/**
 * A course's schedule, the team's side: its owners or admins see what the
 * course published and choose to add it. Adding puts the milestones on a
 * board of theirs (a milestone of the same name moves to the schedule's
 * day; nothing is removed) and sets their check ins to the schedule's
 * rhythm. It is their action, in their own activity; the course never
 * writes here. The course is always the one this team is linked to, so no
 * course id is ever taken from the request.
 */

type LinkedCourse = { id: string; name: string; term: string; linkedAt: Date | null };

/** The course this team is linked to, or null. */
async function linkedCourse(db: Executor, workspaceId: string): Promise<LinkedCourse | null> {
  const [row] = await db
    .select({
      id: courses.id,
      name: courses.name,
      term: courses.term,
      linkedAt: courseTeams.linkedAt,
    })
    .from(courseTeams)
    .innerJoin(courses, eq(courses.id, courseTeams.courseId))
    .where(and(eq(courseTeams.workspaceId, workspaceId), eq(courseTeams.state, 'linked')));
  return row ?? null;
}

/**
 * The version this team added while on the course as it is now: one added
 * before it left and joined again counts as never added, so it may add it
 * again.
 */
async function addedOf(db: Executor, workspaceId: string, course: LinkedCourse) {
  const [row] = await db
    .select({ version: courseScheduleAdds.version, addedAt: courseScheduleAdds.addedAt })
    .from(courseScheduleAdds)
    .where(
      and(
        eq(courseScheduleAdds.workspaceId, workspaceId),
        eq(courseScheduleAdds.courseId, course.id),
      ),
    );
  if (!row || (course.linkedAt && row.addedAt < course.linkedAt)) return null;
  return row;
}

/** A board's milestones as the schedule matches them, in the board's order. */
async function boardMilestones(db: Executor, workspaceId: string, projectId: string) {
  return db
    .select({
      id: milestones.id,
      name: milestones.name,
      targetOn: milestones.targetOn,
      position: milestones.position,
    })
    .from(milestones)
    .where(and(eq(milestones.workspaceId, workspaceId), eq(milestones.projectId, projectId)))
    .orderBy(asc(milestones.position), asc(milestones.id));
}

export type TeamReader = { workspaceId: string; userId: string; mayAdd: boolean };

/**
 * The team's view: its course's schedule, the version it added, and, for
 * someone who may add it and asks about a board they can see, what adding
 * would do there.
 */
export async function teamScheduleView(db: Executor, reader: TeamReader, projectId?: string) {
  const empty = { schedule: null, added: null, mayAdd: reader.mayAdd, board: null };
  const course = await linkedCourse(db, reader.workspaceId);
  if (!course) return empty;
  const [schedule, added] = await Promise.all([
    scheduleOf(db, course.id),
    addedOf(db, reader.workspaceId, course),
  ]);
  if (!schedule) return { ...empty, added };
  let board: ScheduleChange[] | null = null;
  if (projectId && reader.mayAdd) {
    const project = await loadProject(db, reader.workspaceId, projectId, reader.userId);
    board = scheduleChanges(
      schedule.items,
      await boardMilestones(db, reader.workspaceId, project.id),
    );
  }
  return {
    schedule: { ...schedule, course: { name: course.name, term: course.term } },
    added,
    mayAdd: reader.mayAdd,
    board,
  };
}

const boardAbout = (workspaceId: string, projectId: string) => ({
  workspaceId,
  entityType: 'project',
  entityId: projectId,
});

/**
 * The schedule's milestones onto the board: new ones at the end in date
 * order, same-named ones moved to their day. Held to the board's cap, and
 * taken under the same lock the milestone routes use.
 */
async function placeMilestones(
  tx: Tx,
  actor: AuditActor & { id: string },
  workspaceId: string,
  projectId: string,
  items: readonly ScheduleEntry[],
) {
  await holdLock(tx, `milestones:${projectId}`);
  const board = await boardMilestones(tx, workspaceId, projectId);
  const changes = scheduleChanges(items, board);
  const fresh = changes.filter((change) => change.change === 'new');
  const moving = changes.filter((change) => change.change === 'moves');
  if (board.length + fresh.length > MILESTONES_PER_BOARD) {
    throw ApiError.conflict(
      `A board keeps at most ${MILESTONES_PER_BOARD} milestones; choose a board with room`,
      'too_many',
    );
  }
  const byName = new Map(board.map((row) => [milestoneMatchKey(row.name), row]));
  for (const change of moving) {
    const row = byName.get(milestoneMatchKey(change.title));
    if (!row) continue;
    await tx
      .update(milestones)
      .set({ targetOn: change.on, updatedAt: new Date() })
      .where(and(eq(milestones.id, row.id), eq(milestones.workspaceId, workspaceId)));
    await recordAudit(tx, actor, {
      ...boardAbout(workspaceId, projectId),
      eventType: 'milestone.updated',
      payload: { milestoneId: row.id, name: row.name, targetOn: change.on, fields: ['targetOn'] },
    });
  }
  const last = board.reduce((top, row) => Math.max(top, row.position), -1);
  for (const [at, change] of fresh.entries()) {
    const [made] = await tx
      .insert(milestones)
      .values({
        workspaceId,
        projectId,
        name: change.title,
        targetOn: change.on,
        position: last + 1 + at,
        createdBy: actor.id,
      })
      .returning({ id: milestones.id });
    await recordAudit(tx, actor, {
      ...boardAbout(workspaceId, projectId),
      eventType: 'milestone.created',
      payload: { milestoneId: made!.id, name: change.title },
    });
  }
  return { added: fresh.length, moved: moving.length };
}

/**
 * Check ins to the schedule's rhythm, under the settings' lock (taken by
 * the caller). The clock kept is the one already
 * set while check ins are on; otherwise the one asked for, if Robis knows
 * it. A round open now is left to finish.
 */
async function setCheckins(
  tx: Tx,
  actor: AuditActor,
  workspaceId: string,
  plan: CheckinPlan,
  askedZone: string | undefined,
) {
  const [before] = await tx
    .select({ everyWeeks: workspaces.checkinEveryWeeks, timeZone: workspaces.checkinTimeZone })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  if (!before) throw ApiError.notFound('Workspace not found');
  const asked = askedZone === undefined ? null : canonicalZone(askedZone);
  const zone = before.everyWeeks === null && asked ? asked : before.timeZone;
  await tx
    .update(workspaces)
    .set({
      checkinEveryWeeks: plan.everyWeeks,
      checkinWeekday: plan.weekday,
      checkinTimeZone: zone,
      checkinSince: plan.since,
      updatedAt: new Date(),
    })
    .where(eq(workspaces.id, workspaceId));
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: 'workspace.checkins_set',
    payload: {
      enabled: true,
      everyWeeks: plan.everyWeeks,
      weekday: plan.weekday,
      timeZone: zone,
    },
  });
}

export type AddAsked = {
  workspaceId: string;
  projectId: string;
  version: number;
  timeZone?: string;
};

/**
 * An owner's or admin's yes to the course's schedule. The version seen
 * must still be the course's; the same version added before changes
 * nothing, so a retry or a second press never makes a milestone twice.
 * Returns the board changed, or null when nothing was.
 */
export async function addSchedule(
  tx: Tx,
  actor: AuditActor & { id: string },
  asked: AddAsked,
): Promise<{ projectId: string } | null> {
  const { workspaceId } = asked;
  await holdLock(tx, `course-schedule-add:${workspaceId}`);
  const course = await linkedCourse(tx, workspaceId);
  if (!course) throw ApiError.notFound('This team is on no course');
  const schedule: PublishedSchedule | null = await scheduleOf(tx, course.id);
  if (!schedule) throw ApiError.notFound('The course has no schedule');
  if (schedule.version !== asked.version) {
    throw ApiError.conflict(
      'The course changed its schedule while this page was open; look at it again',
      'schedule_changed',
    );
  }
  const before = await addedOf(tx, workspaceId, course);
  if (before && before.version === schedule.version) return null;
  const project = await loadProject(tx, workspaceId, asked.projectId, actor.id);
  // The lock the check in settings take, before any other the writes below
  // take (the board's, the trail's), as the settings route takes it first.
  if (schedule.checkins) await holdLock(tx, `checkins:${workspaceId}`);
  const placed = await placeMilestones(tx, actor, workspaceId, project.id, schedule.items);
  if (schedule.checkins) {
    await setCheckins(tx, actor, workspaceId, schedule.checkins, asked.timeZone);
  }
  const addedAt = new Date();
  await tx
    .insert(courseScheduleAdds)
    .values({
      workspaceId,
      courseId: course.id,
      version: schedule.version,
      addedBy: actor.id,
      addedAt,
    })
    .onConflictDoUpdate({
      target: [courseScheduleAdds.workspaceId, courseScheduleAdds.courseId],
      set: { version: schedule.version, addedBy: actor.id, addedAt },
    });
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: 'course.schedule_added',
    payload: {
      course: course.name,
      version: schedule.version,
      board: project.name,
      ...placed,
      checkins: schedule.checkins !== null,
    },
  });
  return { projectId: project.id };
}
