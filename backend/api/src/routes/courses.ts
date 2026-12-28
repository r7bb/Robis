import type { Database } from '@robis/database';
import { contracts, workspaceIdIn } from '@robis/shared';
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
  addInstructor,
  askTeam,
  createCourse,
  deleteCourse,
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

export async function courseInstructorRoutes(app: FastifyInstance, { db }: { db: Database }) {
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

  /** The person asking and their place on this course, or a 404. */
  async function teacher(request: FastifyRequest, courseId: string) {
    const user = personAsking(request);
    return { user, role: await instructorOf(db, courseId, user.id) };
  }

  serve(app, contracts['courses.list'], { preHandler: read }, async (request) => {
    const user = personAsking(request);
    const [courses, may] = await Promise.all([coursesOf(db, user.id), mayTeach(db, user.id)]);
    return { courses, mayCreate: may };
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
    const { role } = await teacher(request, params.courseId);
    if (role !== 'owner') throw ApiError.forbidden('Only the course’s owner deletes it');
    await db.transaction((tx) => deleteCourse(tx, auditActor(request), params.courseId));
    return undefined;
  });

  serve(
    app,
    contracts['courses.addInstructor'],
    { preHandler: change },
    async (request, { params, body }) => {
      const { role } = await teacher(request, params.courseId);
      if (role !== 'owner') throw ApiError.forbidden('Only the course’s owner adds instructors');
      await db.transaction((tx) => addInstructor(tx, params.courseId, body.email));
      return courseDetail(db, params.courseId, role);
    },
  );

  serve(
    app,
    contracts['courses.removeInstructor'],
    { preHandler: change },
    async (request, { params }) => {
      const { user, role } = await teacher(request, params.courseId);
      await db.transaction((tx) =>
        removeInstructor(tx, {
          courseId: params.courseId,
          actorId: user.id,
          actorRole: role,
          userId: params.userId,
        }),
      );
      return undefined;
    },
  );

  serve(
    app,
    contracts['courses.askTeam'],
    { preHandler: change },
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
      await teacher(request, params.courseId);
      await db.transaction(async (tx) => {
        const removed = await removeTeam(tx, params.courseId, params.workspaceId);
        // The team sees in its activity that it left the course.
        if (removed.state === 'linked') {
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
      return db.transaction((tx) => proposeTeams(tx, params.courseId, body));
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
