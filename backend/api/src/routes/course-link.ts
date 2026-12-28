import type { Database } from '@robis/database';
import { contracts } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve } from '../contract.ts';
import { answerRequest, leaveCourse, linkView } from '../courses/link.ts';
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
 * A course as the team sees it (the team's side of `courses.ts`): the
 * course it is linked to and who teaches it, for everyone here, so nothing
 * the instructors read is hidden from the team; and, for its owners, the
 * courses asking it to join, a yes or a no to each, and leaving.
 */

const READS_PER_MINUTE = 120;
const CHANGES_PER_MINUTE = 20;

/** Whether the reader owns this team, as a person: only an owner links it to a course. */
const isOwner = (request: FastifyRequest) =>
  currentMembership(request).role === 'OWNER' && currentUser(request).kind === 'human';

export async function courseLinkRoutes(app: FastifyInstance, { db }: { db: Database }) {
  const readLimit = rateLimit({ name: 'course-link', limit: READS_PER_MINUTE, windowMs: 60_000 });
  const changeLimit = rateLimit({
    name: 'course-link-change',
    limit: CHANGES_PER_MINUTE,
    windowMs: 60_000,
  });
  const owner = async (request: FastifyRequest) => {
    if (!isOwner(request) || request.agentToken || request.personalToken) {
      throw ApiError.forbidden('Only the team’s owner answers for it');
    }
  };

  serve(
    app,
    contracts['course.link.get'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read'), readLimit] },
    async (request) => linkView(db, currentMembership(request).workspaceId, isOwner(request)),
  );

  serve(
    app,
    contracts['course.link.answer'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read'), changeLimit, owner] },
    async (request, { params, body }) => {
      const { workspaceId } = currentMembership(request);
      await db.transaction((tx) =>
        answerRequest(tx, auditActor(request), {
          workspaceId,
          courseId: params.courseId,
          accept: body.accept,
        }),
      );
      return linkView(db, workspaceId, true);
    },
  );

  serve(
    app,
    contracts['course.link.leave'],
    { preHandler: [requireAuth, requireMembership(db, 'workspace:read'), changeLimit, owner] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      await db.transaction((tx) => leaveCourse(tx, auditActor(request), workspaceId));
      return linkView(db, workspaceId, true);
    },
  );
}
