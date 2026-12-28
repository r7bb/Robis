import { type Database, publishEvent } from '@robis/database';
import { can, contracts } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { previewSchedule, publishSchedule, scheduleOf, teamsAdded } from '../courses/schedule.ts';
import { addSchedule, teamScheduleView } from '../courses/schedule-add.ts';
import { instructorOf, personAsking } from '../courses/store.ts';
import { ApiError } from '../errors.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/**
 * A course's schedule from its syllabus. The course's side (instructors
 * only, anyone else a 404 as in `courses.ts`): read, preview, publish. The
 * team's side: its owners and admins see the linked course's schedule and
 * add it themselves; an instructor has no route that writes into a team.
 */

const READS_PER_MINUTE = 60;
const TEAM_READS_PER_MINUTE = 120;
/** Previews in a minute: one per press while fixing a paste. */
const PREVIEWS_PER_MINUTE = 30;
/** Publishes in an hour: enough to fix a few slips, each read by every linked team. */
const PUBLISHES_PER_HOUR = 10;
/** Adds in a minute, per person: each may place many milestones. */
const ADDS_PER_MINUTE = 10;
const HOUR_MS = 60 * 60_000;

/** Whether the reader may add the schedule: an owner or admin, signed in as themselves. */
const mayAdd = (request: FastifyRequest) =>
  can(currentMembership(request).role, 'checkin:configure') &&
  currentUser(request).kind === 'human' &&
  !request.agentToken &&
  !request.personalToken;

export async function courseScheduleRoutes(app: FastifyInstance, { db }: { db: Database }) {
  const read = [
    requireAuth,
    rateLimit({ name: 'courses-schedule', limit: READS_PER_MINUTE, windowMs: 60_000 }),
  ];
  const previewing = [
    requireAuth,
    rateLimit({ name: 'courses-schedule-preview', limit: PREVIEWS_PER_MINUTE, windowMs: 60_000 }),
  ];
  const publishing = [
    requireAuth,
    rateLimit({ name: 'courses-schedule-publish', limit: PUBLISHES_PER_HOUR, windowMs: HOUR_MS }),
  ];

  /** The person asking, if they teach this course; a 404 for anyone else. */
  async function teacher(request: FastifyRequest, courseId: string) {
    const user = personAsking(request);
    await instructorOf(db, courseId, user.id);
    return user;
  }

  serve(
    app,
    contracts['courses.schedule.get'],
    { preHandler: read },
    async (request, { params }) => {
      await teacher(request, params.courseId);
      const schedule = await scheduleOf(db, params.courseId);
      return { schedule, teams: await teamsAdded(db, params.courseId, schedule?.version ?? null) };
    },
  );

  serve(
    app,
    contracts['courses.schedule.preview'],
    { preHandler: previewing },
    async (request, { params, body }) => {
      await teacher(request, params.courseId);
      return previewSchedule(body.text);
    },
  );

  serve(
    app,
    contracts['courses.schedule.publish'],
    { preHandler: publishing },
    async (request, { params, body }) => {
      const user = await teacher(request, params.courseId);
      const schedule = await db.transaction((tx) =>
        publishSchedule(tx, { ...auditActor(request), id: user.id }, params.courseId, body.text),
      );
      return { schedule };
    },
  );

  const teamRead = rateLimit({
    name: 'course-schedule',
    limit: TEAM_READS_PER_MINUTE,
    windowMs: 60_000,
  });
  const addLimit = rateLimit({
    name: 'course-schedule-add',
    limit: ADDS_PER_MINUTE,
    windowMs: 60_000,
  });
  const person = async (request: FastifyRequest) => {
    if (!mayAdd(request)) {
      throw ApiError.forbidden('Only the team’s owners and admins add the course’s schedule');
    }
  };
  const reader = (request: FastifyRequest) => ({
    workspaceId: currentMembership(request).workspaceId,
    userId: currentUser(request).id,
    mayAdd: mayAdd(request),
  });

  serve(
    app,
    contracts['course.schedule.get'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read'), teamRead] },
    async (request, { query }) => teamScheduleView(db, reader(request), query.projectId),
  );

  serve(
    app,
    contracts['course.schedule.add'],
    {
      preHandler: [requireAuth, requireMembership(db, 'checkin:configure'), addLimit, person],
    },
    async (request, { body }) => {
      const { workspaceId } = currentMembership(request);
      const actor = { ...auditActor(request), id: currentUser(request).id };
      const changed = await db.transaction((tx) =>
        addSchedule(tx, actor, { workspaceId, ...body }),
      );
      if (changed) {
        // The board on show reads its milestones again.
        await publishEvent(db, {
          type: 'milestone.changed',
          workspaceId,
          projectId: changed.projectId,
          actorId: actor.id,
        });
      }
      return teamScheduleView(db, reader(request), body.projectId);
    },
  );
}
