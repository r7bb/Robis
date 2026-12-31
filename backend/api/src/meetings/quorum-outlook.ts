import {
  type Executor,
  meetingAttendees,
  meetings,
  memberNow,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  answerOf,
  can,
  MY_QUORUM_RISKS_SHOWN,
  occurrencesBetween,
  type QuorumOutlook,
  type QuorumRule,
  quorumNeeded,
  quorumOutlook,
  quorumRiskDue,
  ROLES,
  seatToday,
} from '@robis/shared';
import { and, asc, eq, gt, inArray, isNull, lt, or } from 'drizzle-orm';
import { quorumRuleOf } from '../motions/store.ts';
import { type DaySeat, votingSeatsOnDays } from '../motions/voting-seats.ts';
import { seatsOfferedIn } from '../organization/store.ts';

/**
 * Quorum at risk before a meeting (organization mode): from the answers
 * so far, how many of the voting seats held on the meeting's day said
 * yes, beside the quorum the workspace's rule needs. The rules are in
 * `shared/contracts/src/quorum-outlook.ts`. A heads-up only; quorum is
 * counted at the meeting from who is marked present.
 */

type Answered = { userId: string; response: 'pending' | 'yes' | 'no' | 'maybe' };
type Ahead = { id: string; nextStartsAt: Date; canceledAt: Date | null };

/** The outlook from these seats and answers; null with no voting seat held. */
function outlookOf(
  seatsOnDay: readonly DaySeat[],
  attendees: readonly Answered[],
  rule: QuorumRule,
): QuorumOutlook | null {
  const held = seatsOnDay.filter((seat) => seat.userId !== null).length;
  if (held === 0) return null;
  return quorumOutlook({
    votingSeats: seatsOnDay,
    answers: new Map(attendees.map((one) => [one.userId, answerOf(one.response)])),
    needed: quorumNeeded(rule, held),
  });
}

/**
 * The outlook for each meeting still to start and not called off, in a
 * workspace's meetings, by meeting id, in a few queries however many
 * meetings: none for a meeting past, called off or without voting seats
 * held on its day, and none at all outside organization mode. The caller
 * checks the reader may read seats (`seat:read`).
 */
export async function quorumOutlooks(
  db: Executor,
  {
    workspaceId,
    meetings: listed,
    attendeesOf,
    now,
  }: {
    workspaceId: string;
    meetings: readonly Ahead[];
    attendeesOf: (meetingId: string) => readonly Answered[];
    now: Date;
  },
): Promise<Map<string, QuorumOutlook>> {
  const upcoming = listed.filter(
    (one) => one.canceledAt === null && one.nextStartsAt.getTime() > now.getTime(),
  );
  if (upcoming.length === 0) return new Map();
  if (!(await seatsOfferedIn(db, workspaceId))) return new Map();
  // The UTC day, as the live quorum and proxies choose the seats held: so
  // these counts match the quorum line at the meeting, though Your day's
  // timing is on the meeting's own clock.
  const dayOf = (one: Ahead) => seatToday(one.nextStartsAt);
  const [rule, onDays] = await Promise.all([
    quorumRuleOf(db, workspaceId),
    votingSeatsOnDays(db, workspaceId, [...new Set(upcoming.map(dayOf))]),
  ]);
  return new Map(
    upcoming.flatMap((one) => {
      const outlook = outlookOf(onDays.get(dayOf(one)) ?? [], attendeesOf(one.id), rule);
      return outlook ? [[one.id, outlook] as const] : [];
    }),
  );
}

/** Today and tomorrow on any clock fall within this from now. */
const HORIZON_MS = 3 * 86_400_000;
/** Generous: the meetings one person organises or runs over three days. */
const ROWS_READ = 200;

const managingAny = ROLES.filter((role) => can(role, 'meeting:manage_any'));
const managingOwn = ROLES.filter((role) => can(role, 'meeting:manage_own'));

type Candidate = {
  id: string;
  title: string;
  startsAt: Date;
  durationMinutes: number;
  timeZone: string;
  repeatCount: number | null;
  workspaceId: string;
  workspaceName: string;
};

/**
 * Meetings in organization mode that this person may manage (owners and
 * admins any, an organiser their own), not called off, with an occurrence
 * starting within the horizon.
 */
async function managedSoon(
  db: Executor,
  user: { id: string; hasTwoFactor: boolean },
  now: Date,
): Promise<Candidate[]> {
  return db
    .select({
      id: meetings.id,
      title: meetings.title,
      startsAt: meetings.startsAt,
      durationMinutes: meetings.durationMinutes,
      timeZone: meetings.timeZone,
      repeatCount: meetings.repeatCount,
      workspaceId: meetings.workspaceId,
      workspaceName: workspaces.name,
    })
    .from(meetings)
    .innerJoin(workspaces, eq(workspaces.id, meetings.workspaceId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, meetings.workspaceId),
        eq(workspaceMembers.userId, user.id),
        memberNow(),
      ),
    )
    .where(
      and(
        eq(workspaces.organizationMode, true),
        user.hasTwoFactor ? undefined : eq(workspaces.requireTwoFactor, false),
        isNull(meetings.canceledAt),
        gt(meetings.lastStartsAt, now),
        lt(meetings.startsAt, new Date(now.getTime() + HORIZON_MS)),
        or(
          inArray(workspaceMembers.role, managingAny),
          and(eq(meetings.organizerId, user.id), inArray(workspaceMembers.role, managingOwn)),
        ),
      ),
    )
    .orderBy(asc(meetings.lastStartsAt), asc(meetings.id))
    .limit(ROWS_READ);
}

/** The next start after `now`, if it falls today or tomorrow on the meeting's clock. */
function dueStart(meeting: Candidate, now: Date): Date | null {
  const next = occurrencesBetween(meeting, now, new Date(now.getTime() + HORIZON_MS)).find(
    (start) => start.getTime() > now.getTime(),
  );
  return next && quorumRiskDue(next, now, meeting.timeZone) ? next : null;
}

export type MyQuorumRisk = {
  meetingId: string;
  workspaceId: string;
  workspaceName: string;
  title: string;
  startsAt: Date;
  outlook: QuorumOutlook;
};

/** Every invitee's answer to these meetings, by meeting. */
async function answersFor(db: Executor, meetingIds: readonly string[]) {
  const rows =
    meetingIds.length === 0
      ? []
      : await db
          .select({
            meetingId: meetingAttendees.meetingId,
            userId: meetingAttendees.userId,
            response: meetingAttendees.response,
          })
          .from(meetingAttendees)
          .where(inArray(meetingAttendees.meetingId, [...meetingIds]));
  return (meetingId: string) => rows.filter((row) => row.meetingId === meetingId);
}

/**
 * Your day's meetings with quorum at risk: those this person may manage,
 * in every workspace in organization mode they are in, starting today or
 * tomorrow on the meeting's clock, where fewer voting seats said yes than
 * quorum needs. Soonest first, at most `MY_QUORUM_RISKS_SHOWN`.
 */
export async function myQuorumRisks(
  db: Executor,
  user: { id: string; hasTwoFactor: boolean },
  now: Date,
): Promise<MyQuorumRisk[]> {
  const due = (await managedSoon(db, user, now)).flatMap((meeting) => {
    const next = dueStart(meeting, now);
    return next ? [{ ...meeting, nextStartsAt: next, canceledAt: null }] : [];
  });
  const attendeesOf = await answersFor(
    db,
    due.map((meeting) => meeting.id),
  );
  const workspaceIds = [...new Set(due.map((meeting) => meeting.workspaceId))];
  // Seats are read by every role (`seat:read`), so by whoever manages a meeting.
  const outlooks = await Promise.all(
    workspaceIds.map((workspaceId) =>
      quorumOutlooks(db, {
        workspaceId,
        meetings: due.filter((meeting) => meeting.workspaceId === workspaceId),
        attendeesOf,
        now,
      }),
    ),
  );
  const outlookOfMeeting = new Map(outlooks.flatMap((one) => [...one]));
  return due
    .flatMap((meeting) => {
      const outlook = outlookOfMeeting.get(meeting.id);
      if (!outlook?.atRisk) return [];
      const { id, title, workspaceId, workspaceName, nextStartsAt } = meeting;
      return [
        { meetingId: id, workspaceId, workspaceName, title, startsAt: nextStartsAt, outlook },
      ];
    })
    .sort(
      (a, b) =>
        a.startsAt.getTime() - b.startsAt.getTime() || a.meetingId.localeCompare(b.meetingId),
    )
    .slice(0, MY_QUORUM_RISKS_SHOWN);
}
