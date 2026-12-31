import {
  type Database,
  meetingAttendees,
  meetings,
  memberNow,
  notify,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  awayAt,
  canonicalZone,
  MEETING_SOON_GRACE_MS,
  MEETING_SOON_LEAD_MINUTES,
  meetingSoonKey,
  startsSoon,
} from '@robis/shared';
import { log } from '@robis/telemetry/log';
import { and, asc, eq, gte, isNull, lte, ne } from 'drizzle-orm';

/** The job that looks for meetings about to start. */
export const MEETING_SOON_JOB = 'meetings.soon';

/** How often it looks: each minute, so a heads-up goes nine to ten minutes before. */
export const MEETING_SOON_INTERVAL_MS = 60_000;

const MINUTE_MS = 60_000;

type Meeting = {
  id: string;
  workspaceId: string;
  title: string;
  startsAt: Date;
  durationMinutes: number;
  timeZone: string;
  repeatCount: number | null;
  joinUrl: string | null;
};

/**
 * Who in this meeting is to hear, read at the moment of telling: people
 * (not agents) still in it and still in its workspace, who have not said
 * no, with their days off and clock. Joined to the meeting as it was read,
 * so one called off or moved in between tells nobody here; the next pass
 * reads it afresh.
 */
async function attendeesNow(db: Database, meeting: Meeting) {
  return db
    .select({
      userId: users.id,
      timeOff: users.timeOff,
      localZone: users.localTimeZone,
      quietZone: users.quietZone,
    })
    .from(meetingAttendees)
    .innerJoin(meetings, eq(meetings.id, meetingAttendees.meetingId))
    .innerJoin(users, eq(users.id, meetingAttendees.userId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.userId, users.id),
        eq(workspaceMembers.workspaceId, meetings.workspaceId),
        memberNow(),
      ),
    )
    .where(
      and(
        eq(meetingAttendees.meetingId, meeting.id),
        ne(meetingAttendees.response, 'no'),
        eq(users.kind, 'human'),
        isNull(users.deletedAt),
        isNull(meetings.canceledAt),
        eq(meetings.startsAt, meeting.startsAt),
        eq(meetings.durationMinutes, meeting.durationMinutes),
        eq(meetings.timeZone, meeting.timeZone),
        meeting.repeatCount === null
          ? isNull(meetings.repeatCount)
          : eq(meetings.repeatCount, meeting.repeatCount),
      ),
    );
}

/** Tell everyone in one meeting that one of its occurrences starts soon, once each. */
async function tellAbout(db: Database, meeting: Meeting, start: Date) {
  const people = await attendeesNow(db, meeting);
  const told = people.filter((person) => {
    const zone = canonicalZone(person.localZone ?? person.quietZone ?? 'UTC') ?? 'UTC';
    return !awayAt(person.timeOff, start, zone);
  });
  const endsAt = new Date(start.getTime() + meeting.durationMinutes * MINUTE_MS);
  await notify(
    db,
    told.map((person) => ({
      userId: person.userId,
      workspaceId: meeting.workspaceId,
      actorId: null,
      kind: 'meeting_soon',
      entityType: 'meeting',
      entityId: meeting.id,
      // The occurrence's start is in the key: each week of a repeat is told
      // once, and a meeting moved is told again at its new time.
      dedupeKey: meetingSoonKey(meeting.id, start),
      payload: {
        meetingId: meeting.id,
        title: meeting.title,
        // So the inbox says how long is left as it is read, not as it was sent.
        startsAt: start.toISOString(),
        endsAt: endsAt.toISOString(),
        ...(meeting.joinUrl ? { joinUrl: meeting.joinUrl } : {}),
      },
    })),
  );
}

/**
 * About ten minutes before each occurrence of a meeting, one-off or weekly,
 * everyone in it hears that it starts soon, with its link to join. Every
 * pass, each minute, reads the meetings afresh: one called off or moved is
 * never told at its old time, and nothing is said of an occurrence that
 * began more than a minute ago, so a worker catching up after a stop does
 * not send a pile of stale notices. Each person's settings, paused pushes
 * and quiet hours are applied by `notify`, which also makes each notice at
 * most once; anyone away that day is passed over. One meeting that fails is
 * logged and the rest still go.
 */
export async function runMeetingSoonScan(db: Database, now: Date = new Date()) {
  const from = new Date(now.getTime() - MEETING_SOON_GRACE_MS);
  const to = new Date(now.getTime() + MEETING_SOON_LEAD_MINUTES * MINUTE_MS);
  const near = await db
    .select({
      id: meetings.id,
      workspaceId: meetings.workspaceId,
      title: meetings.title,
      startsAt: meetings.startsAt,
      durationMinutes: meetings.durationMinutes,
      timeZone: meetings.timeZone,
      repeatCount: meetings.repeatCount,
      joinUrl: meetings.joinUrl,
    })
    .from(meetings)
    .where(
      and(
        isNull(meetings.canceledAt),
        // Some occurrence may start in the window: the last is not over it, the first not past it.
        gte(meetings.lastStartsAt, from),
        lte(meetings.startsAt, to),
      ),
    )
    .orderBy(asc(meetings.startsAt));

  for (const meeting of near) {
    for (const start of startsSoon(meeting, now)) {
      try {
        await tellAbout(db, meeting, start);
      } catch (error) {
        log.error('meetings.soon: one meeting failed; the rest go on', {
          err: error,
          meetingId: meeting.id,
        });
      }
    }
  }
}
