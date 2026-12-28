import { type Database, publishEvent } from '@robis/database';
import { can, contracts, isUuid } from '@robis/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { serve, shape } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { notifyFeedMentions } from '../feed/post-mentions.ts';
import { newcomerCatchUp } from '../handover/catch-up.ts';
import { type HandoverDone, handOn } from '../handover/hand-on.ts';
import { holdingsOf } from '../handover/holdings.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { withIdempotency } from '../plugins/idempotency.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { assertCanManage, findMember } from './members.ts';

/** Holdings and catch-ups read in a minute: a dialog or a page opened, not a loop. */
const READS_PER_MINUTE = 30;
/** Handovers in a minute: one on the way out, with room for a retry. */
const HANDOVERS_PER_MINUTE = 10;

/**
 * Joining or leaving mid-term (`handover/`). What someone holds is read,
 * and handed on, by them or by an admin who may remove them; anyone else
 * is refused, and a stranger to the workspace finds nothing. A newcomer's
 * catch-up is read by anyone in the workspace, guests included, each part
 * as they may read it.
 */

/**
 * The member whose holdings are asked about, if the asker may hand them on:
 * themselves (a person, not an agent), or someone an admin may remove.
 */
async function subjectOf(db: Database, request: FastifyRequest, userId: string) {
  const { workspaceId, role } = currentMembership(request);
  const asker = currentUser(request);
  if (!isUuid(userId)) throw ApiError.notFound('That user is not a member of this workspace');
  const target = await findMember(db, workspaceId, userId);
  if (!target) throw ApiError.notFound('That user is not a member of this workspace');
  if (userId === asker.id) {
    if (asker.kind === 'agent') throw ApiError.forbidden('An admin removes an agent');
    return userId;
  }
  if (!can(role, 'member:remove')) {
    throw ApiError.forbidden('Only they, or an admin who may remove them, hand their work on');
  }
  assertCanManage(role, target.role);
  return userId;
}

/** Open pages hear of what moved, once it has. Never fails the request. */
async function announce(
  db: Database,
  app: FastifyInstance,
  { workspaceId, actorId }: { workspaceId: string; actorId: string },
  done: HandoverDone,
) {
  try {
    for (const { id, projectId } of done.changed.issues) {
      await publishEvent(db, {
        type: 'issue.updated',
        workspaceId,
        projectId,
        issueId: id,
        actorId,
      });
    }
    for (const meetingId of done.changed.meetings) {
      await publishEvent(db, { type: 'meeting.changed', workspaceId, meetingId, actorId });
    }
    if (done.note) {
      await publishEvent(db, { type: 'feed.changed', workspaceId, postId: done.note.id, actorId });
      await notifyFeedMentions(db, {
        workspaceId,
        actorId,
        postId: done.note.id,
        text: done.note.body,
      });
    }
  } catch (error) {
    app.log.warn({ err: error }, 'handover: change not announced');
  }
}

export async function handoverRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;
  const reading = rateLimit({ name: 'handover-read', limit: READS_PER_MINUTE, windowMs: 60_000 });
  const writing = rateLimit({
    name: 'handover-write',
    limit: HANDOVERS_PER_MINUTE,
    windowMs: 60_000,
  });

  serve(
    app,
    contracts['members.holdings'],
    { preHandler: [requireAuth, reading, requireMembership(db, 'workspace:read')] },
    async (request, { params: { userId } }) => {
      const { workspaceId, role } = currentMembership(request);
      const subjectId = await subjectOf(db, request, userId);
      const askerId = currentUser(request).id;
      return holdingsOf(db, { workspaceId, subjectId, askerId }, can(role, 'post:create'));
    },
  );

  serve(
    app,
    contracts['members.handover'],
    { preHandler: [requireAuth, writing, requireMembership(db, 'workspace:read')] },
    async (request, { params: { userId }, body }, reply) => {
      const { workspaceId, role } = currentMembership(request);
      const asker = currentUser(request);
      const subjectId = await subjectOf(db, request, userId);
      const note = body.note ?? '';
      if (note && !can(role, 'post:create')) {
        throw new ApiError(403, 'note_not_allowed', 'Only members post on the feed');
      }
      return withIdempotency(db, request, reply, 200, async () => {
        const done = await db.transaction((tx) =>
          handOn(tx, {
            workspaceId,
            subjectId,
            asker: { id: asker.id, role, agent: asker.kind === 'agent' },
            actor: auditActor(request),
            issues: body.issues,
            decisions: body.decisions,
            meetings: body.meetings,
            note,
          }),
        );
        await announce(db, app, { workspaceId, actorId: asker.id }, done);
        return shape(contracts['members.handover'], {
          changed: {
            issues: done.changed.issues.length,
            decisions: done.changed.decisions.length,
            meetings: done.changed.meetings.length,
          },
          skipped: done.skipped,
          noteId: done.note?.id ?? null,
        });
      });
    },
  );

  serve(
    app,
    contracts['joining.catchUp'],
    { preHandler: [requireAuth, reading, requireMembership(db, 'workspace:read')] },
    async (request) => {
      const { workspaceId } = currentMembership(request);
      return newcomerCatchUp(db, { workspaceId, readerId: currentUser(request).id });
    },
  );
}
