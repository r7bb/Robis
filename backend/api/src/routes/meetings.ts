import {
  type AuditActor,
  committees,
  type Database,
  type Executor,
  enqueue,
  type MeetingChange,
  type MeetingJob,
  meetingAttendees,
  meetingCheckIns,
  meetings,
  memberNow,
  NOTIFY_MEETING_JOB,
  noticeWindow,
  publishEvent,
  recordAudit,
  type Tx,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { can, contracts, isUuid, noticeShort, type Role } from '@robis/shared';
import { and, asc, eq, gte, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { serve } from '../contract.ts';
import { ApiError } from '../errors.ts';
import { committeeCheck, committeesShownTo } from '../meetings/committee.ts';
import { insertMeeting } from '../meetings/create.ts';
import { overtakeHeadsUps } from '../meetings/heads-up.ts';
import { noticeBeforeEdit, withdrawIfReworded } from '../meetings/notice.ts';
import { noticeDaysIn, noticeOnMove } from '../meetings/notice-period.ts';
import { myQuorumRisks, quorumOutlooks } from '../meetings/quorum-outlook.ts';
import { GRACE_MINUTES, lastStartOf, nextStartSql, withNext } from '../meetings/schedule.ts';
import { storeMeetingResponse } from '../meetings/write.ts';
import {
  auditActor,
  currentMembership,
  currentUser,
  requireAuth,
  requireMembership,
  requirePicture,
} from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';

/** Your day asks on load and now and then after: far more than a person reads. */
const MY_DAY_READS_PER_MINUTE = 30;

/**
 * Scheduled meetings.
 *
 * Robis stores the plan and nothing else. There is no conferencing provider
 * behind this: `joinUrl` is a link the organiser supplies, validated only as
 * an https URL. Minting rooms on someone's service would put a third-party
 * dependency -- and that provider's data handling -- on the request path for
 * a feature whose real job is "everyone can see what is happening when".
 */

type MeetingRow = {
  id: string;
  title: string;
  startsAt: Date;
  durationMinutes: number;
  joinUrl: string | null;
  organizerId: string | null;
  canceledAt: Date | null;
  timeZone: string;
  repeatCount: number | null;
};

export async function loadMeeting(
  db: Executor,
  workspaceId: string,
  meetingId: string,
): Promise<MeetingRow> {
  if (!isUuid(meetingId)) throw ApiError.notFound('Meeting not found');

  const [meeting] = await db
    .select({
      id: meetings.id,
      title: meetings.title,
      startsAt: meetings.startsAt,
      durationMinutes: meetings.durationMinutes,
      joinUrl: meetings.joinUrl,
      organizerId: meetings.organizerId,
      canceledAt: meetings.canceledAt,
      timeZone: meetings.timeZone,
      repeatCount: meetings.repeatCount,
    })
    .from(meetings)
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)))
    .limit(1);

  if (!meeting) throw ApiError.notFound('Meeting not found');
  return meeting;
}

/**
 * Organisers manage their own meetings; admins manage anyone's.
 *
 * The organiser may be null -- their account was deleted -- in which case
 * only the `manage_any` holders are left, which is the right answer: an
 * orphaned meeting should not be editable by whoever happens to be looking.
 */
export function canManageMeeting(
  meeting: Pick<MeetingRow, 'organizerId'>,
  userId: string,
  role: Parameters<typeof can>[0],
): boolean {
  const isOrganizer = meeting.organizerId !== null && meeting.organizerId === userId;
  return isOrganizer ? can(role, 'meeting:manage_own') : can(role, 'meeting:manage_any');
}

export function assertCanManage(
  meeting: MeetingRow,
  userId: string,
  role: Parameters<typeof can>[0],
) {
  if (!canManageMeeting(meeting, userId, role)) throw ApiError.forbidden();
}

/**
 * Hand a meeting to someone else to organise, or to nobody (then only an
 * admin manages it), as a handover on leaving does: by whoever may manage
 * it, only while `from` still organises it, the new organiser asked along
 * if not already, and recorded as any change to the meeting is. Live
 * pages hear of it from the caller, once the change is in.
 */
export async function handOverMeeting(
  tx: Tx,
  actor: AuditActor,
  change: {
    workspaceId: string;
    meetingId: string;
    from: string;
    to: string | null;
    by: { id: string; role: Role };
  },
): Promise<'changed' | 'not_theirs'> {
  const { workspaceId, meetingId, from, to, by } = change;
  const meeting = await loadMeeting(tx, workspaceId, meetingId);
  if (meeting.canceledAt) throw ApiError.notFound('Meeting not found');
  assertCanManage(meeting, by.id, by.role);
  const [moved] = await tx
    .update(meetings)
    .set({ organizerId: to, updatedAt: new Date() })
    .where(
      and(
        eq(meetings.id, meetingId),
        eq(meetings.workspaceId, workspaceId),
        eq(meetings.organizerId, from),
      ),
    )
    .returning({ title: meetings.title });
  if (!moved) return 'not_theirs';
  if (to) {
    await tx.insert(meetingAttendees).values({ meetingId, userId: to }).onConflictDoNothing();
  }
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'meeting',
    entityId: meetingId,
    eventType: 'meeting.updated',
    payload: { title: moved.title, fields: ['organizerId'] },
  });
  return 'changed';
}

type Shape = Pick<MeetingRow, 'title' | 'startsAt' | 'durationMinutes' | 'joinUrl'>;

/**
 * What an edit did, as attendees would care (C3): a new time or length moved
 * it, a new title or link changed it. An agenda edit, or a save that left
 * everything as it was, is no news.
 */
function meetingChange(before: Shape, after: Shape): MeetingChange | null {
  if (
    before.startsAt.getTime() !== after.startsAt.getTime() ||
    before.durationMinutes !== after.durationMinutes
  ) {
    return 'moved';
  }
  return before.title !== after.title || before.joinUrl !== after.joinUrl ? 'changed' : null;
}

/**
 * Tell the attendees a meeting moved, changed or was called off (C3). Edits
 * of one kind inside one notice window are one notice (`noticeWindow`), so a
 * meeting moved ten times in a minute tells people once, at its last time.
 */
async function queueMeetingNotice(
  tx: Executor,
  meetingId: string,
  change: MeetingChange,
  actorId: string,
) {
  const when = change === 'canceled' ? 'once' : noticeWindow();
  const job: MeetingJob = { meetingId, change, actorId, eventId: `${meetingId}:${change}:${when}` };
  await enqueue(tx, NOTIFY_MEETING_JOB, job);
}

export async function meetingRoutes(app: FastifyInstance, opts: { db: Database }) {
  const { db } = opts;

  /**
   * Attendees for a set of meetings, in one query.
   *
   * Fetched as a batch and grouped in memory rather than per meeting: the
   * list endpoint returns a page of meetings, and a query per row is the
   * textbook N+1.
   */
  async function attendeesFor(meetingIds: string[]) {
    if (meetingIds.length === 0) return new Map<string, AttendeeRow[]>();

    const rows = await db
      .select({
        meetingId: meetingAttendees.meetingId,
        userId: meetingAttendees.userId,
        name: users.name,
        response: meetingAttendees.response,
      })
      .from(meetingAttendees)
      .innerJoin(users, eq(users.id, meetingAttendees.userId))
      .where(inArray(meetingAttendees.meetingId, meetingIds))
      .orderBy(asc(users.name));

    const byMeeting = new Map<string, AttendeeRow[]>();
    for (const row of rows) {
      const { meetingId, ...attendee } = row;
      const bucket = byMeeting.get(meetingId);
      if (bucket) bucket.push(attendee);
      else byMeeting.set(meetingId, [attendee]);
    }

    return byMeeting;
  }

  type AttendeeRow = {
    userId: string;
    name: string;
    response: (typeof meetingAttendees.$inferSelect)['response'];
  };

  serve(
    app,
    contracts['meetings.quorumRisks'],
    {
      preHandler: [
        requireAuth,
        requirePicture,
        rateLimit({ name: 'my-quorum-risks', limit: MY_DAY_READS_PER_MINUTE, windowMs: 60_000 }),
      ],
    },
    async (request) => {
      const user = currentUser(request);
      if (user.kind === 'agent') return { meetings: [] };
      return { meetings: await myQuorumRisks(db, user, new Date()) };
    },
  );

  serve(
    app,
    contracts['meetings.list'],
    { preHandler: [requireAuth, requireMembership(db, 'meeting:read')] },
    async (request, { query: { scope, committeeId } }) => {
      const { workspaceId, role } = currentMembership(request);
      // Guests and agents never learn which committee a meeting is for.
      const seesCommittees = committeesShownTo(role);

      /*
       * "Upcoming" includes a meeting that started a little while ago.
       *
       * A call drops off the panel the instant it begins otherwise, which is
       * exactly when someone running late needs the join link. The cutoff is
       * on the start time rather than the computed end so the index on
       * `(workspace_id, starts_at)` can still serve it.
       */
      const cutoff = new Date(Date.now() - GRACE_MINUTES * 60_000);

      // On the last occurrence's start, so a weekly meeting stays upcoming
      // until its last week (B8).
      const timeFilter =
        scope === 'past'
          ? or(lt(meetings.lastStartsAt, cutoff), sql`${meetings.canceledAt} is not null`)
          : and(gte(meetings.lastStartsAt, cutoff), isNull(meetings.canceledAt));

      const rows = await db
        .select({
          id: meetings.id,
          title: meetings.title,
          agenda: meetings.agenda,
          startsAt: meetings.startsAt,
          durationMinutes: meetings.durationMinutes,
          joinUrl: meetings.joinUrl,
          canceledAt: meetings.canceledAt,
          organizerId: meetings.organizerId,
          organizerName: users.name,
          timeZone: meetings.timeZone,
          repeatCount: meetings.repeatCount,
          noticePublishedAt: meetings.noticePublishedAt,
          noticeGivenAt: meetings.noticeGivenAt,
          committeeId: meetings.committeeId,
          committeeName: committees.name,
          // Whether people may check themselves in now (organization mode); never the code.
          checkInOpen: sql<boolean>`exists (
            select 1 from ${meetingCheckIns} c
            where c.meeting_id = ${meetings}.id and c.workspace_id = ${meetings}.workspace_id
              and c.closed_at is null and c.expires_at > now())`,
        })
        .from(meetings)
        .leftJoin(users, eq(users.id, meetings.organizerId))
        .leftJoin(
          committees,
          and(eq(committees.id, meetings.committeeId), eq(committees.workspaceId, workspaceId)),
        )
        .where(
          and(
            eq(meetings.workspaceId, workspaceId),
            timeFilter,
            committeeId && seesCommittees ? eq(meetings.committeeId, committeeId) : undefined,
          ),
        )
        .orderBy(scope === 'past' ? sql`${meetings.lastStartsAt} desc` : nextStartSql(cutoff))
        .limit(50);

      const [byMeeting, [workspace], noticeDays] = await Promise.all([
        attendeesFor(rows.map((row) => row.id)),
        // Whether a notice may go on the public record; never its address.
        db
          .select({ on: sql<boolean>`${workspaces.publicRecordToken} is not null` })
          .from(workspaces)
          .where(eq(workspaces.id, workspaceId)),
        noticeDaysIn(db, workspaceId),
      ]);
      const timed = rows.map(({ noticeGivenAt, ...row }) =>
        withNext(
          {
            ...(seesCommittees ? row : { ...row, committeeId: null, committeeName: null }),
            // Short of the days of notice the rules ask for, counted to the first start.
            shortNotice: noticeShort({
              noticeGivenAt,
              startsAt: row.startsAt,
              noticeDays,
              timeZone: row.timeZone,
            }),
          },
          cutoff,
        ),
      );
      // Upcoming by the next occurrence: a weekly one comes round again.
      if (scope !== 'past')
        timed.sort((a, b) => a.nextStartsAt.getTime() - b.nextStartsAt.getTime());
      // Quorum ahead of each meeting still to start, for whoever reads seats.
      const outlooks = can(role, 'seat:read')
        ? await quorumOutlooks(db, {
            workspaceId,
            meetings: timed,
            attendeesOf: (meetingId) => byMeeting.get(meetingId) ?? [],
            now: new Date(),
          })
        : new Map();

      return {
        meetings: timed.map((row) => ({
          ...row,
          attendees: byMeeting.get(row.id) ?? [],
          quorumOutlook: outlooks.get(row.id) ?? null,
        })),
        publicRecordOn: workspace?.on ?? false,
      };
    },
  );

  serve(
    app,
    contracts['meetings.create'],
    { preHandler: [requireAuth, requireMembership(db, 'meeting:create')] },
    async (request, { body: input }) => {
      const user = currentUser(request);
      const { workspaceId, role } = currentMembership(request);

      /*
       * Invitees are intersected with the workspace roster.
       *
       * The ids arrive from the client, so taking them at face value would
       * let a member attach arbitrary users to a meeting -- a way to put a
       * row in a stranger's calendar, and to confirm that a given user id
       * exists. The intersection makes both impossible, and quietly drops
       * anything that does not belong rather than leaking which ids were bad.
       */
      const requested = new Set(input.attendeeIds ?? []);
      requested.delete(user.id);

      const invitees =
        requested.size > 0
          ? await db
              .select({ userId: workspaceMembers.userId })
              .from(workspaceMembers)
              .where(
                and(
                  eq(workspaceMembers.workspaceId, workspaceId),
                  inArray(workspaceMembers.userId, [...requested]),
                  memberNow(),
                ),
              )
          : [];

      const created = await db.transaction(async (tx) => {
        // A committee of this workspace, or none (organization mode).
        await committeeCheck(tx, workspaceId, input.committeeId, role);
        return insertMeeting(
          tx,
          { ...auditActor(request), id: user.id },
          workspaceId,
          {
            title: input.title,
            agenda: input.agenda ?? null,
            startsAt: input.startsAt,
            durationMinutes: input.durationMinutes,
            joinUrl: input.joinUrl ?? null,
            timeZone: input.timeZone,
            repeatCount: input.repeatCount ?? null,
            committeeId: input.committeeId ?? null,
          },
          invitees.map((invitee) => invitee.userId),
        );
      });

      await publishEvent(db, {
        type: 'meeting.changed',
        workspaceId,
        meetingId: created.id,
        actorId: user.id,
      });

      return { meeting: withNext(created, new Date()) };
    },
  );

  serve(
    app,
    contracts['meetings.update'],
    { preHandler: [requireAuth, requireMembership(db, 'meeting:read')] },
    async (request, { params: { meetingId }, body: input }) => {
      const user = currentUser(request);
      const { workspaceId, role } = currentMembership(request);

      const meeting = await loadMeeting(db, workspaceId, meetingId);
      assertCanManage(meeting, user.id, role);

      if (meeting.canceledAt) {
        throw ApiError.conflict('That meeting was cancelled', 'meeting_canceled');
      }

      // The schedule as it will be, so the last start is kept true (B8).
      const schedule = {
        startsAt: input.startsAt ?? meeting.startsAt,
        durationMinutes: input.durationMinutes ?? meeting.durationMinutes,
        timeZone: input.timeZone ?? meeting.timeZone,
        repeatCount: input.repeatCount !== undefined ? input.repeatCount : meeting.repeatCount,
      };

      const updated = await db.transaction(async (tx) => {
        await committeeCheck(tx, workspaceId, input.committeeId, role);
        const before = await noticeBeforeEdit(tx, workspaceId, meetingId);
        const [edited] = await tx
          .update(meetings)
          .set({
            ...input,
            lastStartsAt: lastStartOf(schedule),
            updatedAt: new Date(),
            ...noticeOnMove(meeting.startsAt, schedule.startsAt),
          })
          .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)))
          .returning();

        if (!edited) throw ApiError.notFound('Meeting not found');
        // New words take a published notice down; a new time alone keeps it up.
        const withdrawn = await withdrawIfReworded(tx, auditActor(request), {
          workspaceId,
          meetingId,
          before,
          after: edited,
        });
        const row = withdrawn ? { ...edited, noticePublishedAt: null } : edited;

        /*
         * Moving a meeting resets everyone else's answer.
         *
         * "Yes" meant yes to a particular time. Carrying it across a reschedule
         * would show the organiser a room full of confirmed attendees who never
         * agreed to the new slot. The organiser's own row is left alone.
         */
        if (input.startsAt) {
          await tx
            .update(meetingAttendees)
            .set({ response: 'pending', respondedAt: null })
            .where(
              and(
                eq(meetingAttendees.meetingId, meetingId),
                sql`${meetingAttendees.userId} <> ${user.id}::uuid`,
              ),
            );
        }

        const change = meetingChange(meeting, row);
        if (change) await queueMeetingNotice(tx, meetingId, change, user.id);
        // A heads-up already told for a start the meeting no longer has says it moved.
        await overtakeHeadsUps(tx, row);

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'meeting',
          entityId: meetingId,
          eventType: 'meeting.updated',
          payload: {
            title: row.title,
            fields: Object.keys(input),
            ...(input.startsAt
              ? { from: meeting.startsAt.toISOString(), to: input.startsAt.toISOString() }
              : {}),
          },
        });

        return row;
      });

      await publishEvent(db, {
        type: 'meeting.changed',
        workspaceId,
        meetingId,
        actorId: user.id,
      });

      return { meeting: withNext(updated, new Date()) };
    },
  );

  /**
   * Cancel, rather than delete.
   *
   * A meeting that simply disappears tells the people who were planning
   * around it nothing. The row stays, marked, so the past view can show that
   * it was called off and by implication that it is not merely forgotten.
   */
  serve(
    app,
    contracts['meetings.delete'],
    { preHandler: [requireAuth, requireMembership(db, 'meeting:read')] },
    async (request, { params: { meetingId } }) => {
      const user = currentUser(request);
      const { workspaceId, role } = currentMembership(request);

      const meeting = await loadMeeting(db, workspaceId, meetingId);
      assertCanManage(meeting, user.id, role);

      await db.transaction(async (tx) => {
        const canceled = await tx
          .update(meetings)
          .set({ canceledAt: new Date(), updatedAt: new Date() })
          .where(
            and(
              eq(meetings.id, meetingId),
              eq(meetings.workspaceId, workspaceId),
              // Keeps the first cancellation's timestamp if this runs twice.
              isNull(meetings.canceledAt),
            ),
          )
          .returning({ id: meetings.id });

        // A repeat cancel changed nothing, so it records nothing.
        if (canceled.length === 0) return;
        await queueMeetingNotice(tx, meetingId, 'canceled', user.id);
        await overtakeHeadsUps(tx, { ...meeting, canceledAt: new Date() });

        await recordAudit(tx, auditActor(request), {
          workspaceId,
          entityType: 'meeting',
          entityId: meetingId,
          eventType: 'meeting.canceled',
          payload: { title: meeting.title, startsAt: meeting.startsAt.toISOString() },
        });
      });

      await publishEvent(db, {
        type: 'meeting.changed',
        workspaceId,
        meetingId,
        actorId: user.id,
      });

      return undefined;
    },
  );

  /**
   * RSVP.
   *
   * Always for the caller: there is no user id in the payload, so one person
   * cannot answer on another's behalf. Upserted because anyone who can read
   * the meeting may reply to it, including a member who was never explicitly
   * invited -- a workspace-wide meeting has no invite list to be on.
   */
  serve(
    app,
    contracts['meetings.respond'],
    { preHandler: [requireAuth, requireMembership(db, 'meeting:read')] },
    async (request, { params: { meetingId }, body: input }) => {
      const user = currentUser(request);
      const { workspaceId } = currentMembership(request);

      const meeting = await loadMeeting(db, workspaceId, meetingId);

      if (meeting.canceledAt) {
        throw ApiError.conflict('That meeting was cancelled', 'meeting_canceled');
      }

      await db.transaction((tx) =>
        storeMeetingResponse(tx, auditActor(request), {
          workspaceId,
          meeting: { id: meetingId, title: meeting.title },
          userId: user.id,
          response: input.response,
          at: new Date(),
        }),
      );

      return { ok: true as const, response: input.response };
    },
  );
}
