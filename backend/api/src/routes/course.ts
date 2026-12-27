import type { Database } from '@robis/database';
import { COURSE_CONSENT_VERSION, canonicalZone, contracts } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { courseStateFor, viewerOf } from '../course/store.ts';
import { answerCourse, markObserver, setCourseMode } from '../course/write.ts';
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
      await db.transaction((tx) =>
        setCourseMode(tx, auditActor(request), workspaceId, { on: body.on, zone: asked }),
      );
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
        await db.transaction((tx) =>
          answerCourse(tx, {
            workspaceId,
            userId: viewer.id,
            answer: body.answer,
            version: body.version,
            requestId: request.id,
          }),
        );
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
        markObserver(tx, auditActor(request), { workspaceId, userId, observer: body.observer }),
      );
      return stateOf(request);
    },
  );
}
