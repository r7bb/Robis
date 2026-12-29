import {
  type Database,
  meetings,
  publishEvent,
  recordAudit,
  type Tx,
  workspaces,
} from '@robis/database';
import { contracts } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { assertMayPublish } from '../may-publish.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { assertCanManage, loadMeeting } from './meetings.ts';

/**
 * A meeting's notice on the public record: so the people an organization
 * represents know when it meets and what it will discuss, and can come or
 * comment. Its organiser, or an admin, puts it there while the record is
 * on, as a person (not an agent) with a confirmed address, as every route
 * that speaks in public asks; a cancelled meeting is not published. Taking
 * it off needs only the right to manage the meeting, and works at any
 * time, the record on or off. What the page shows of it is in
 * `public-record/notices.ts`: never the join link.
 *
 * Already as asked changes nothing and records nothing; each change is an
 * audit event (`meeting.notice_published`, `meeting.notice_withdrawn`).
 */

/** Publishing and taking off, per person an hour: far more than any organiser needs. */
const NOTICE_CHANGES_PER_HOUR = 60;
const HOUR_MS = 60 * 60_000;

export async function meetingNoticeRoutes(app: FastifyInstance, { db }: { db: Database }) {
  const changeLimit = rateLimit({
    name: 'meeting-notice',
    limit: NOTICE_CHANGES_PER_HOUR,
    windowMs: HOUR_MS,
  });

  serve(
    app,
    contracts['meetings.notice'],
    { preHandler: [requireAuth, requireMembership(db, 'meeting:read'), changeLimit] },
    async (request, { params: { meetingId }, body: { published } }) => {
      const user = currentUser(request);
      const { workspaceId, role } = currentMembership(request);
      assertCanManage(await loadMeeting(db, workspaceId, meetingId), user.id, role);
      if (published) await assertMayPublish(db, request);

      const outcome = await db.transaction(async (tx) => {
        const held = await heldMeeting(tx, workspaceId, meetingId);
        // Already as asked: the time it went up stays, and nothing is recorded.
        if (published === (held.noticePublishedAt !== null)) {
          return { at: held.noticePublishedAt, changed: false };
        }
        if (published) await assertMayGoUp(tx, workspaceId, held);
        const at = published ? new Date() : null;
        await tx
          .update(meetings)
          .set({ noticePublishedAt: at, updatedAt: new Date() })
          .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)));
        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'meeting',
          entityId: meetingId,
          eventType: published ? 'meeting.notice_published' : 'meeting.notice_withdrawn',
          payload: { title: held.title },
        });
        return { at, changed: true };
      });

      if (outcome.changed) {
        await publishEvent(db, {
          type: 'meeting.changed',
          workspaceId,
          meetingId,
          actorId: user.id,
        });
      }
      return { noticePublishedAt: outcome.at };
    },
  );
}

type HeldMeeting = { title: string; canceledAt: Date | null; noticePublishedAt: Date | null };

/** The meeting, locked until the change is in, so a cancel cannot slip past the check. */
async function heldMeeting(tx: Tx, workspaceId: string, meetingId: string): Promise<HeldMeeting> {
  const [held] = await tx
    .select({
      title: meetings.title,
      canceledAt: meetings.canceledAt,
      noticePublishedAt: meetings.noticePublishedAt,
    })
    .from(meetings)
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)))
    .for('update');
  if (!held) throw ApiError.notFound('Meeting not found');
  return held;
}

/** A notice goes up only for a meeting that stands, while the record is on. */
async function assertMayGoUp(tx: Tx, workspaceId: string, held: HeldMeeting): Promise<void> {
  if (held.canceledAt) throw ApiError.conflict('That meeting was cancelled', 'meeting_canceled');
  const [workspace] = await tx
    .select({ token: workspaces.publicRecordToken })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .for('share');
  if (!workspace?.token) throw ApiError.conflict('The public record is off', 'public_record_off');
}
