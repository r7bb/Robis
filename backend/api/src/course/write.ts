import {
  type AuditActor,
  courseConsents,
  holdLock,
  recordAccountEvent,
  recordAudit,
  type Tx,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { COURSE_CHECKIN_WEEKS, type CourseAnswer, dayIn } from '@robis/shared';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { leaveOnCourseOff } from '../courses/link.ts';
import { ApiError } from '../errors.ts';
import { quietSocialExtras } from '../workspaces/social-extras.ts';
import { courseRowOf } from './store.ts';

/**
 * Course mode's writes (D5), shared by its routes and the demo data: the
 * admin's setting, a member's answer and the observer's seat, each with
 * the audit events the routes record. Every one runs inside the caller's
 * transaction.
 */

/**
 * The lock the check in settings, course mode and organization mode share,
 * so none of them cross.
 */
export const checkinsLock = (workspaceId: string) => `checkins:${workspaceId}`;

/**
 * Course mode on or off. On turns on check ins every four weeks if they
 * were off (a schedule an admin already set is kept); off ends any
 * observer at once and forgets every answer. Asked for the state it is
 * already in: on again, with check ins since turned off, turns them back
 * on (in the zone asked for, if any); anything else changes nothing.
 * `now` is when it happens: check ins count their rounds from its day.
 */
export async function setCourseMode(
  tx: Tx,
  actor: AuditActor,
  workspaceId: string,
  asked: { on: boolean; zone: string | null; now?: Date },
) {
  const now = asked.now ?? new Date();
  await holdLock(tx, checkinsLock(workspaceId));
  const [before] = await tx
    .select({
      on: workspaces.courseMode,
      organization: workspaces.organizationMode,
      everyWeeks: workspaces.checkinEveryWeeks,
      weekday: workspaces.checkinWeekday,
      timeZone: workspaces.checkinTimeZone,
    })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  if (!before) throw ApiError.notFound('Workspace not found');
  // A workspace is a course team or a student organization, never both (O8).
  if (asked.on && !before.on && before.organization) {
    throw ApiError.conflict(
      'This workspace is a student organization; turn off organization mode first',
      'organization_on',
    );
  }
  if (before.on === asked.on) {
    if (asked.on && before.everyWeeks === null) {
      await checkinsOn(tx, actor, workspaceId, before, asked.zone, now);
    }
    return;
  }
  if (asked.on) await turnOn(tx, actor, workspaceId, before, asked.zone, now);
  else await turnOff(tx, actor, workspaceId);
}

/**
 * A member's own answer to what course mode records, to the words the
 * page showed: stored with when, and written to their own account history
 * once per change. The same answer to the same words again is not news.
 */
export async function answerCourse(
  tx: Tx,
  asked: {
    workspaceId: string;
    userId: string;
    answer: CourseAnswer;
    version: string;
    requestId: string | null;
  },
) {
  const { workspaceId, userId, answer, version } = asked;
  await holdLock(tx, `course-answer:${workspaceId}:${userId}`);
  const row = await courseRowOf(tx, workspaceId);
  if (!row) throw ApiError.notFound('Workspace not found');
  if (!row.on) throw ApiError.conflict('This team is not for a course', 'course_off');
  const [stored] = await tx
    .select({ answer: courseConsents.answer, version: courseConsents.version })
    .from(courseConsents)
    .where(and(eq(courseConsents.workspaceId, workspaceId), eq(courseConsents.userId, userId)));
  if (stored?.answer === answer && stored.version === version) return;
  await tx
    .insert(courseConsents)
    .values({ workspaceId, userId, answer, version })
    .onConflictDoUpdate({
      target: [courseConsents.workspaceId, courseConsents.userId],
      set: { answer, version, answeredAt: new Date() },
    });
  await recordAccountEvent(tx, userId, 'auth.course_answered', {
    payload: { workspace: row.name, answer, version },
    requestId: asked.requestId,
  });
}

/** The seat to mark, in this workspace, or a 404. */
async function seatOf(tx: Tx, workspaceId: string, userId: string) {
  const [target] = await tx
    .select({
      role: workspaceMembers.role,
      since: workspaceMembers.observerSince,
      kind: users.kind,
      username: users.username,
    })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));
  if (!target) throw ApiError.notFound('That user is not a member of this workspace');
  return target;
}

/** Why this seat cannot be made the observer, refused; nothing when it can. */
function refuseObserver(courseOn: boolean, target: { kind: string; role: string }) {
  if (!courseOn) throw ApiError.conflict('Turn on course mode first', 'course_off');
  if (target.kind !== 'human') throw new ApiError(403, 'agent_observer', 'An agent never observes');
  if (target.role !== 'GUEST') {
    throw ApiError.badRequest('Only a guest can be the observer', 'not_guest');
  }
}

/**
 * Mark a guest's seat as the observer's, or clear it, with an audit event
 * when it changes. Only a person who is a guest here, only while course
 * mode is on; one observer at a time, so a new one takes the place of
 * whoever it was.
 */
export async function markObserver(
  tx: Tx,
  actor: AuditActor,
  asked: { workspaceId: string; userId: string; observer: boolean },
) {
  const { workspaceId, userId, observer } = asked;
  await holdLock(tx, checkinsLock(workspaceId));
  const row = await courseRowOf(tx, workspaceId);
  if (!row) throw ApiError.notFound('Workspace not found');
  const target = await seatOf(tx, workspaceId, userId);
  if (observer) refuseObserver(row.on, target);
  if ((target.since !== null) === observer) return;
  const replaced = observer ? await endObservers(tx, workspaceId) : [];
  await tx
    .update(workspaceMembers)
    .set({ observerSince: observer ? new Date() : null })
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));
  for (const seat of [...replaced, { userId, username: target.username, observer }]) {
    await recordAudit(tx, actor, {
      workspaceId,
      entityType: 'member',
      entityId: seat.userId,
      eventType: 'course.observer_set',
      payload: { observer: seat.observer },
      personal: { subjectId: seat.userId, fields: { username: seat.username } },
    });
  }
}

/** Clear every observer's seat here, returning whose, for the audit trail. */
async function endObservers(tx: Tx, workspaceId: string) {
  const ended = await tx
    .update(workspaceMembers)
    .set({ observerSince: null })
    .where(
      and(eq(workspaceMembers.workspaceId, workspaceId), isNotNull(workspaceMembers.observerSince)),
    )
    .returning({ userId: workspaceMembers.userId });
  if (ended.length === 0) return [];
  const names = await tx
    .select({ userId: users.id, username: users.username })
    .from(users)
    .where(
      inArray(
        users.id,
        ended.map((seat) => seat.userId),
      ),
    );
  return names.map((seat) => ({ ...seat, observer: false }));
}

type Before = { everyWeeks: number | null; weekday: number; timeZone: string };

/**
 * Course mode on, and check ins with it if they were off; the Social
 * extras pack goes off with it unless an owner already chose (X6).
 */
async function turnOn(
  tx: Tx,
  actor: AuditActor,
  workspaceId: string,
  before: Before,
  askedZone: string | null,
  now: Date,
) {
  await tx
    .update(workspaces)
    .set({ courseMode: true, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId));
  const checkinsTurnedOn = before.everyWeeks === null;
  if (checkinsTurnedOn) await checkinsOn(tx, actor, workspaceId, before, askedZone, now);
  const socialExtrasTurnedOff = await quietSocialExtras(tx, workspaceId);
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: 'workspace.course_mode',
    payload: { enabled: true, checkinsTurnedOn, socialExtrasTurnedOff },
  });
}

/** Check ins every four weeks from `now`'s day, in the zone asked for or the one kept. */
async function checkinsOn(
  tx: Tx,
  actor: AuditActor,
  workspaceId: string,
  before: Before,
  askedZone: string | null,
  now: Date,
) {
  const zone = askedZone ?? before.timeZone;
  await tx
    .update(workspaces)
    .set({
      checkinEveryWeeks: COURSE_CHECKIN_WEEKS,
      checkinTimeZone: zone,
      checkinSince: dayIn(now, zone),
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
      everyWeeks: COURSE_CHECKIN_WEEKS,
      weekday: before.weekday,
      timeZone: zone,
    },
  });
}

/**
 * Course mode off: every observer stops at once, and every answer is
 * forgotten, so turning it on again asks everyone afresh. Check ins stay.
 */
async function turnOff(tx: Tx, actor: AuditActor, workspaceId: string) {
  await tx
    .update(workspaces)
    .set({ courseMode: false, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId));
  const ended = await endObservers(tx, workspaceId);
  await tx.delete(courseConsents).where(eq(courseConsents.workspaceId, workspaceId));
  await leaveOnCourseOff(tx, actor, workspaceId);
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: 'workspace.course_mode',
    payload: { enabled: false, observersEnded: ended.length },
  });
}
