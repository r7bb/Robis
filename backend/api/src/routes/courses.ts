import type { Database } from '@robis/database';
import { COURSE_ASKS_PER_DAY, contracts, workspaceIdIn } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import {
  type ObserverReader,
  readCheckins,
  readDecisions,
  readOverview,
  readRecord,
} from '../course/observer-reads.ts';
import { courseHealth } from '../courses/health.ts';
import {
  acceptInstructor,
  declineInstructor,
  invitationsFor,
  inviteInstructor,
  withdrawInstructor,
} from '../courses/instructor-invites.ts';
import { recordLink } from '../courses/link.ts';
import { createTeams, discardRoster, proposalOf, proposeTeams } from '../courses/roster.ts';
import {
  assertReadableTeam,
  courseDetail,
  coursesOf,
  instructorOf,
  mayTeach,
  personAsking,
} from '../courses/store.ts';
import {
  askTeam,
  createCourse,
  deleteCourse,
  deleteMadeTeam,
  removeInstructor,
  removeTeam,
} from '../courses/write.ts';
import { ApiError } from '../errors.ts';
import { auditActor, requireAuth } from '../plugins/authz.ts';
import { withIdempotency } from '../plugins/idempotency.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * Courses (instructor side): a course above team workspaces, its
 * instructors, the teams asked to join, and each linked team read the way
 * its observer reads it. Who may ask is checked in each handler, after a
 * sandbox has been refused, and anyone not teaching the course is answered
 * 404. The team's own side is in `course-link.ts`.
 */

const READS_PER_MINUTE = 60;
const CHANGES_PER_MINUTE = 20;
/** Courses one person may make in an hour: a term's worth, not a script's. */
const COURSES_PER_HOUR = 10;
/** Rosters read in an hour: enough to fix one a few times over. */
const ROSTERS_PER_HOUR = 30;
/** Rounds of teams made in an hour: each makes many workspaces and sends many invitations. */
const TEAM_MAKING_PER_HOUR = 5;
const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

export async function courseInstructorRoutes(
  app: FastifyInstance,
  { db, invitesPerDay }: { db: Database; invitesPerDay: number },
) {
  const read = [
    requireAuth,
    rateLimit({ name: 'courses', limit: READS_PER_MINUTE, windowMs: 60_000 }),
  ];
  const change = [
    requireAuth,
    rateLimit({ name: 'courses-change', limit: CHANGES_PER_MINUTE, windowMs: 60_000 }),
  ];
  const making = [
    requireAuth,
    rateLimit({ name: 'courses-create', limit: COURSES_PER_HOUR, windowMs: HOUR_MS }),
  ];
  const reading = [
    requireAuth,
    rateLimit({ name: 'courses-roster', limit: ROSTERS_PER_HOUR, windowMs: HOUR_MS }),
  ];
  const forming = [
    requireAuth,
    rateLimit({ name: 'courses-teams', limit: TEAM_MAKING_PER_HOUR, windowMs: HOUR_MS }),
  ];
  const asking = [
    requireAuth,
    rateLimit({ name: 'courses-ask', limit: COURSE_ASKS_PER_DAY, windowMs: DAY_MS }),
  ];

  /** The person asking and their place on this course, or a 404. */
  async function teacher(request: FastifyRequest, courseId: string) {
    const user = personAsking(request);
    return { user, role: await instructorOf(db, courseId, user.id) };
  }

  serve(app, contracts['courses.list'], { preHandler: read }, async (request) => {
    const user = personAsking(request);
    const [courses, may, invitations] = await Promise.all([
      coursesOf(db, user.id),
      mayTeach(db, user.id),
      invitationsFor(db, user.id),
    ]);
    return { courses, mayCreate: may, invitations };
  });

  serve(
    app,
    contracts['courses.create'],
    { preHandler: making },
    async (request, { body }, reply) => {
      const user = personAsking(request);
      return withIdempotency(db, request, reply, 201, async () => {
        const courseId = await db.transaction((tx) => createCourse(tx, user.id, body));
        return courseDetail(db, courseId, 'owner');
      });
    },
  );

  serve(app, contracts['courses.get'], { preHandler: read }, async (request, { params }) => {
    const { role } = await teacher(request, params.courseId);
    return courseDetail(db, params.courseId, role);
  });

  serve(app, contracts['courses.health'], { preHandler: read }, async (request, { params }) => {
    await teacher(request, params.courseId);
    return courseHealth(db, params.courseId);
  });

  serve(app, contracts['courses.delete'], { preHandler: change }, async (request, { params }) => {
    const { user, role } = await teacher(request, params.courseId);
    if (role !== 'owner') throw ApiError.forbidden('Only the course’s owner deletes it');
    await db.transaction((tx) =>
      deleteCourse(tx, { ...auditActor(request), id: user.id }, params.courseId),
    );
    return undefined;
  });

  serve(
    app,
    contracts['courses.addInstructor'],
    { preHandler: change },
    async (request, { params, body }) => {
      const { user, role } = await teacher(request, params.courseId);
      if (role !== 'owner') throw ApiError.forbidden('Only the course’s owner adds instructors');
      await db.transaction((tx) =>
        inviteInstructor(tx, { courseId: params.courseId, actorId: user.id, email: body.email }),
      );
      return { asked: true as const };
    },
  );

  serve(
    app,
    contracts['courses.withdrawInstructor'],
    { preHandler: change },
    async (request, { params }) => {
      const { user } = await teacher(request, params.courseId);
      await db.transaction((tx) =>
        withdrawInstructor(tx, {
          courseId: params.courseId,
          actorId: user.id,
          invitationId: params.invitationId,
        }),
      );
      return undefined;
    },
  );

  serve(
    app,
    contracts['courses.invitation.accept'],
    { preHandler: change },
    async (request, { params }) => {
      const user = personAsking(request);
      const courseId = await db.transaction((tx) =>
        acceptInstructor(tx, user.id, params.invitationId),
      );
      return { courseId };
    },
  );

  serve(
    app,
    contracts['courses.invitation.decline'],
    { preHandler: change },
    async (request, { params }) => {
      const user = personAsking(request);
      await db.transaction((tx) => declineInstructor(tx, user.id, params.invitationId));
      return undefined;
    },
  );

  serve(
    app,
    contracts['courses.removeInstructor'],
    { preHandler: change },
    async (request, { params }) => {
      const { user } = await teacher(request, params.courseId);
      await db.transaction((tx) =>
        removeInstructor(tx, {
          courseId: params.courseId,
          actorId: user.id,
          userId: params.userId,
        }),
      );
      return undefined;
    },
  );

  serve(
    app,
    contracts['courses.askTeam'],
    { preHandler: asking },
    async (request, { params, body }) => {
      const { user } = await teacher(request, params.courseId);
      const workspaceId = workspaceIdIn(body.workspace);
      if (!workspaceId) {
        throw ApiError.badRequest('Paste the team’s address, or its id', 'bad_workspace');
      }
      await db.transaction((tx) =>
        askTeam(tx, { courseId: params.courseId, workspaceId, requestedBy: user.id }),
      );
      return { asked: true as const };
    },
  );

  serve(
    app,
    contracts['courses.removeTeam'],
    { preHandler: change },
    async (request, { params }) => {
      const { user } = await teacher(request, params.courseId);
      await db.transaction(async (tx) => {
        const removed = await removeTeam(tx, { ...params, actorId: user.id });
        // The team sees in its activity that it left the course (unless the
        // course made it, nobody joined, and it went).
        if (removed.state === 'linked' && !removed.removed) {
          await recordLink(
            tx,
            auditActor(request),
            params.workspaceId,
            'course.unlinked',
            removed.course,
          );
        }
      });
      return undefined;
    },
  );

  serve(
    app,
    contracts['courses.deleteTeam'],
    { preHandler: change },
    async (request, { params }) => {
      const { user, role } = await teacher(request, params.courseId);
      if (role !== 'owner') throw ApiError.forbidden('Only the course’s owner deletes a team');
      await db.transaction((tx) => deleteMadeTeam(tx, { ...params, actorId: user.id }));
      return undefined;
    },
  );

  serve(app, contracts['courses.roster.get'], { preHandler: read }, async (request, { params }) => {
    await teacher(request, params.courseId);
    return { proposal: await proposalOf(db, params.courseId) };
  });

  serve(
    app,
    contracts['courses.roster.propose'],
    { preHandler: reading },
    async (request, { params, body }) => {
      await teacher(request, params.courseId);
      const { csv, min, max } = body;
      return db.transaction((tx) => proposeTeams(tx, params.courseId, { csv, min, max }));
    },
  );

  serve(
    app,
    contracts['courses.roster.discard'],
    { preHandler: change },
    async (request, { params }) => {
      await teacher(request, params.courseId);
      await db.transaction((tx) => discardRoster(tx, params.courseId));
      return undefined;
    },
  );

  serve(
    app,
    contracts['courses.roster.createTeams'],
    { preHandler: forming },
    async (request, { params, body }, reply) => {
      const { user, role } = await teacher(request, params.courseId);
      return withIdempotency(db, request, reply, 201, async () => {
        await db.transaction((tx) =>
          createTeams(
            tx,
            { ...auditActor(request), id: user.id },
            {
              courseId: params.courseId,
              teams: body.teams,
              timeZone: body.timeZone,
              confirmInvitations: body.confirmInvitations,
              invitesPerDay,
            },
          ),
        );
        return courseDetail(db, params.courseId, role);
      });
    },
  );

  /** The person reading and the linked team, as the observer's reads take them. */
  async function readerFor(
    request: FastifyRequest,
    params: { courseId: string; workspaceId: string },
  ): Promise<ObserverReader> {
    const { user } = await teacher(request, params.courseId);
    await assertReadableTeam(db, params.courseId, params.workspaceId);
    return { workspaceId: params.workspaceId, viewerId: user.id, actor: auditActor(request) };
  }

  serve(
    app,
    contracts['courses.team.overview'],
    { preHandler: read },
    async (request, { params }) => readOverview(db, await readerFor(request, params)),
  );
  serve(
    app,
    contracts['courses.team.record'],
    { preHandler: read },
    async (request, { params, query }) =>
      readRecord(db, await readerFor(request, params), params.userId, query),
  );
  serve(
    app,
    contracts['courses.team.checkins'],
    { preHandler: read },
    async (request, { params }) => readCheckins(db, await readerFor(request, params)),
  );
  serve(
    app,
    contracts['courses.team.decisions'],
    { preHandler: read },
    async (request, { params }) => readDecisions(db, await readerFor(request, params)),
  );
}
