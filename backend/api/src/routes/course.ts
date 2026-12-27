import {
  courseConsents,
  type Database,
  holdLock,
  recordAccountEvent,
  recordAudit,
  type Tx,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  COURSE_CHECKIN_WEEKS,
  COURSE_CONSENT_VERSION,
  canonicalZone,
  contracts,
  dayIn,
} from '@robis/shared';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { courseRowOf, courseStateFor, viewerOf } from '../course/store.ts';
import { ApiError } from '../errors.ts';
import { auditActor, currentMembership, requireAuth, requireMembership } from '../plugins/authz.ts';
import { withIdempotency } from '../plugins/idempotency.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * Course mode (D5): an admin's one setting, "This team is for a course",
 * each member's answer to what is recorded and who can see it, and an
 * admin's choice of a guest as the observer. The observer's own reads are
 * in `observer.ts`.
 */

/** Reads one person may make in a minute: the page, the prompt and their refreshes. */
const READS_PER_MINUTE = 120;
/** Changes one admin may make in a minute. */
const CHANGES_PER_MINUTE = 20;
/** Answers one person may give in a minute. */
const ANSWERS_PER_MINUTE = 20;

export async function courseRoutes(app: FastifyInstance, { db }: { db: Database }) {
  const readLimit = rateLimit({ name: 'course', limit: READS_PER_MINUTE, windowMs: 60_000 });
  const changeLimit = rateLimit({
    name: 'course-change',
    limit: CHANGES_PER_MINUTE,
    windowMs: 60_000,
  });
  const answerLimit = rateLimit({
    name: 'course-answer',
    limit: ANSWERS_PER_MINUTE,
    windowMs: 60_000,
  });

  const stateOf = (request: FastifyRequest) =>
    courseStateFor(db, currentMembership(request).workspaceId, viewerOf(request));

  serve(
    app,
    contracts['course.get'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read'), readLimit] },
    async (request) => stateOf(request),
  );

  /**
   * On turns on check ins every four weeks if they were off (a schedule an
   * admin already set is kept), and every member is asked at their next
   * visit. Off ends any observer at once and forgets every answer, so
   * turning it on again asks everyone afresh; check ins stay.
   *
   * Asked for the state it is already in: on again, with check ins since
   * turned off, turns them back on (in the time zone sent, if any);
   * anything else changes nothing and returns the state as it is.
   */
  serve(
    app,
    contracts['course.set'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:update'), changeLimit] },
    async (request, { body }) => {
      const { workspaceId } = currentMembership(request);
      const asked = body.timeZone === undefined ? null : canonicalZone(body.timeZone);
      if (body.timeZone !== undefined && !asked) {
        throw ApiError.badRequest('That is not a time zone Robis knows', 'bad_time_zone');
      }
      await db.transaction(async (tx) => {
        // The same lock as the check in settings, so the two never cross.
        await holdLock(tx, `checkins:${workspaceId}`);
        const [before] = await tx
          .select({
            on: workspaces.courseMode,
            everyWeeks: workspaces.checkinEveryWeeks,
            weekday: workspaces.checkinWeekday,
            timeZone: workspaces.checkinTimeZone,
          })
          .from(workspaces)
          .where(eq(workspaces.id, workspaceId));
        if (!before) throw ApiError.notFound('Workspace not found');
        if (before.on === body.on) {
          if (body.on && before.everyWeeks === null) {
            await checkinsOn(tx, request, workspaceId, before, asked);
          }
          return;
        }
        if (body.on) await turnOn(tx, request, workspaceId, before, asked);
        else await turnOff(tx, request, workspaceId);
      });
      return stateOf(request);
    },
  );

  /**
   * A member's own answer, through the same path as agreeing to the terms:
   * to the words the page showed (refused when they changed), stored with
   * when, and written to the person's own account history once per change.
   * Guests and agents are not asked (`contribution:read_own`).
   */
  serve(
    app,
    contracts['course.answer'],
    { preHandler: [requireAuth, requireMembership(db, 'contribution:read_own'), answerLimit] },
    async (request, { body }, reply) => {
      const { workspaceId } = currentMembership(request);
      const viewer = viewerOf(request);
      if (body.version !== COURSE_CONSENT_VERSION) {
        throw ApiError.conflict(
          'What course mode records changed while this page was open; reload to read it',
          'words_changed',
        );
      }
      return withIdempotency(db, request, reply, 200, async () => {
        await db.transaction(async (tx) => {
          await holdLock(tx, `course-answer:${workspaceId}:${viewer.id}`);
          const row = await courseRowOf(tx, workspaceId);
          if (!row) throw ApiError.notFound('Workspace not found');
          if (!row.on) throw ApiError.conflict('This team is not for a course', 'course_off');
          const [stored] = await tx
            .select({ answer: courseConsents.answer, version: courseConsents.version })
            .from(courseConsents)
            .where(
              and(
                eq(courseConsents.workspaceId, workspaceId),
                eq(courseConsents.userId, viewer.id),
              ),
            );
          // The same answer to the same words again is not news.
          if (stored?.answer === body.answer && stored.version === body.version) return;
          await tx
            .insert(courseConsents)
            .values({ workspaceId, userId: viewer.id, answer: body.answer, version: body.version })
            .onConflictDoUpdate({
              target: [courseConsents.workspaceId, courseConsents.userId],
              set: { answer: body.answer, version: body.version, answeredAt: new Date() },
            });
          await recordAccountEvent(tx, viewer.id, 'auth.course_answered', {
            payload: { workspace: row.name, answer: body.answer, version: body.version },
            requestId: request.id,
          });
        });
        return stateOf(request);
      });
    },
  );

  /**
   * Make a guest the observer, or stop. Only a person who is a guest here,
   * only while course mode is on: an agent never observes, and a member
   * already reads the team's records as one of it.
   */
  serve(
    app,
    contracts['course.setObserver'],
    { preHandler: [requireAuth, requireMembership(db, 'member:set_role'), changeLimit] },
    async (request, { params: { userId }, body }) => {
      const { workspaceId } = currentMembership(request);
      await db.transaction((tx) =>
        markObserver(tx, request, { workspaceId, userId, observer: body.observer }),
      );
      return stateOf(request);
    },
  );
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

/** Mark a guest's seat as the observer's, or clear it, with an audit event when it changes. */
async function markObserver(
  tx: Tx,
  request: FastifyRequest,
  asked: { workspaceId: string; userId: string; observer: boolean },
) {
  const { workspaceId, userId, observer } = asked;
  await holdLock(tx, `checkins:${workspaceId}`);
  const row = await courseRowOf(tx, workspaceId);
  if (!row) throw ApiError.notFound('Workspace not found');
  const target = await seatOf(tx, workspaceId, userId);
  if (observer) refuseObserver(row.on, target);
  if ((target.since !== null) === observer) return;
  // One observer at a time: a new one takes the place of whoever it was.
  const replaced = observer ? await endObservers(tx, workspaceId) : [];
  await tx
    .update(workspaceMembers)
    .set({ observerSince: observer ? new Date() : null })
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));
  const actor = auditActor(request);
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

/** Course mode on, and check ins with it if they were off. */
async function turnOn(
  tx: Tx,
  request: FastifyRequest,
  workspaceId: string,
  before: Before,
  askedZone: string | null,
) {
  await tx
    .update(workspaces)
    .set({ courseMode: true, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId));
  const checkinsTurnedOn = before.everyWeeks === null;
  if (checkinsTurnedOn) await checkinsOn(tx, request, workspaceId, before, askedZone);
  await recordAudit(tx, auditActor(request), {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: 'workspace.course_mode',
    payload: { enabled: true, checkinsTurnedOn },
  });
}

/** Check ins every four weeks from today, in the zone asked for or the one kept. */
async function checkinsOn(
  tx: Tx,
  request: FastifyRequest,
  workspaceId: string,
  before: Before,
  askedZone: string | null,
) {
  const now = new Date();
  const zone = askedZone ?? before.timeZone;
  await tx
    .update(workspaces)
    .set({
      checkinEveryWeeks: COURSE_CHECKIN_WEEKS,
      checkinTimeZone: zone,
      checkinSince: dayIn(now, zone),
      updatedAt: now,
    })
    .where(eq(workspaces.id, workspaceId));
  await recordAudit(tx, auditActor(request), {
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
async function turnOff(tx: Tx, request: FastifyRequest, workspaceId: string) {
  await tx
    .update(workspaces)
    .set({ courseMode: false, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId));
  const ended = await endObservers(tx, workspaceId);
  await tx.delete(courseConsents).where(eq(courseConsents.workspaceId, workspaceId));
  await recordAudit(tx, auditActor(request), {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: 'workspace.course_mode',
    payload: { enabled: false, observersEnded: ended.length },
  });
}
