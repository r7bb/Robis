import {
  committees,
  decisionSources,
  decisions,
  type Executor,
  meetingAgendaItems,
  meetingAttendees,
  meetings,
  memberNow,
  resolutionSeats,
  resolutions,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  decisionKey,
  MINUTES_RESOLUTIONS_MAX,
  type MinutesAgendaItem,
  type MinutesMotion,
  type MinutesRecord,
  type MinutesResolution,
  type MotionsBoard,
  resolutionCounts,
  seatToday,
  tookMinutes,
} from '@robis/shared';
import { and, asc, desc, eq, gt, inArray, isNull, lt, lte, ne, type SQL, sql } from 'drizzle-orm';
import { decisionOpenToAll } from '../decisions/store.ts';
import { ApiError } from '../errors.ts';
import { noticeColumns, shortNoticeOf } from '../meetings/notice-period.ts';
import { proxyVotesRecord } from '../motions/proxy-read.ts';
import { type MeetingRow, motionsBoard, type Viewer, votingSeats } from '../motions/store.ts';

/**
 * A meeting's record, as minutes are drafted from it (O5): the meeting
 * and the committee it is a meeting of,
 * who was present and whether that made quorum (counted with the seats
 * held on the meeting's day), who sent apologies and which voting seat
 * holders were absent (by name alone), which seats voted by proxy and
 * through whom (never the instructions), whether it was called at short
 * notice, its motions as the motions board shows them
 * (a secret ballot as totals at most, and none under three votes), and
 * the decisions taken in it, its agenda items in order (never their
 * documents; a closed session item only marked so, to be counted), and the written resolutions decided since the last meeting
 * (never their notes, nor who declared an interest). Every query is held
 * to the workspace.
 */

type Board = MotionsBoard['motions'][number];

/** A motion as the minutes record it, from the board's view of it. */
function recorded(motion: Board): MinutesMotion {
  return {
    text: motion.text,
    originalText: motion.originalText,
    amendment: motion.parentMotionId !== null,
    movedBy: { seatName: motion.movedBy.seatName, name: motion.movedBy.name },
    secondedBy: motion.secondedBy
      ? { seatName: motion.secondedBy.seatName, name: motion.secondedBy.name }
      : null,
    state: motion.state,
    method: motion.method,
    result: motion.result ? { adopted: motion.result.adopted, totals: motion.result.totals } : null,
    // Only a roll call names votes; the board never has a secret ballot's.
    // Only a settled roll call's votes: an open one is still being cast.
    rollCall:
      motion.method === 'roll_call' &&
      motion.rollCall &&
      (motion.state === 'adopted' || motion.state === 'failed')
        ? motion.rollCall.map(({ seatName, vote }) => ({ seatName, vote }))
        : null,
    // A seat that declared an interest never voted on it.
    declared: motion.interests.map((one) => one.seatName),
  };
}

/** Main motions in the order moved, each followed by its own amendments. */
function inOrder(motions: readonly Board[]): Board[] {
  const amendmentsOf = (id: string) => motions.filter((one) => one.parentMotionId === id);
  return motions
    .filter((one) => one.parentMotionId === null)
    .flatMap((main) => [main, ...amendmentsOf(main.id)]);
}

/**
 * Decisions decided in the meeting: those it is a source of. A decision
 * on a private board stays out, and so does one a private board kept after
 * it was deleted, as the minutes are read by everyone who may read the
 * meeting and may later be public word for word.
 */
async function decidedAt(db: Executor, workspaceId: string, meetingId: string) {
  const rows = await db
    .select({ number: decisions.number, title: decisions.title })
    .from(decisionSources)
    .innerJoin(
      decisions,
      and(eq(decisions.id, decisionSources.decisionId), eq(decisions.workspaceId, workspaceId)),
    )
    .where(
      and(
        eq(decisionSources.workspaceId, workspaceId),
        eq(decisionSources.kind, 'meeting'),
        eq(decisionSources.refId, meetingId),
        eq(decisions.status, 'decided'),
        decisionOpenToAll(),
      ),
    )
    .orderBy(asc(decisions.number));
  return rows.map((row) => ({ key: decisionKey(row.number), title: row.title }));
}

/**
 * The meeting's agenda items in order, each with its presenter's name,
 * whether it was on the consent agenda (and taken out) and, once the
 * chair ran it, the minutes it took. A linked document stays out:
 * it may be one not everyone may open.
 */
async function agendaItemsOf(
  db: Executor,
  workspaceId: string,
  meetingId: string,
): Promise<MinutesAgendaItem[]> {
  const rows = await db
    .select({
      title: meetingAgendaItems.title,
      purpose: meetingAgendaItems.purpose,
      minutes: meetingAgendaItems.minutes,
      presenter: users.name,
      startedAt: meetingAgendaItems.startedAt,
      endedAt: meetingAgendaItems.endedAt,
      consent: meetingAgendaItems.consent,
      pulledAt: meetingAgendaItems.pulledAt,
      closed: meetingAgendaItems.closed,
    })
    .from(meetingAgendaItems)
    .leftJoin(users, eq(users.id, meetingAgendaItems.presenterId))
    .where(
      and(
        eq(meetingAgendaItems.workspaceId, workspaceId),
        eq(meetingAgendaItems.meetingId, meetingId),
      ),
    )
    .orderBy(asc(meetingAgendaItems.position));
  return rows.map(({ startedAt, endedAt, consent, pulledAt, closed, ...row }) => ({
    ...row,
    // A closed item is only counted: its words never reach the minutes.
    ...(closed ? { title: '', presenter: null, closed } : { presenter: row.presenter ?? null }),
    tookMinutes: tookMinutes(startedAt?.toISOString() ?? null, endedAt?.toISOString() ?? null),
    consent: consent ? (pulledAt ? 'pulled' : 'listed') : null,
  }));
}

/**
 * When the meeting before this one began: the latest in the workspace
 * that starts before it and was not called off. Null when there is none.
 */
async function lastMeetingStart(
  db: Executor,
  workspaceId: string,
  meeting: { id: string; startsAt: Date },
): Promise<Date | null> {
  const [before] = await db
    .select({ startsAt: meetings.startsAt })
    .from(meetings)
    .where(
      and(
        eq(meetings.workspaceId, workspaceId),
        ne(meetings.id, meeting.id),
        lt(meetings.startsAt, meeting.startsAt),
        isNull(meetings.canceledAt),
      ),
    )
    .orderBy(desc(meetings.startsAt))
    .limit(1);
  return before?.startsAt ?? null;
}

/**
 * When a resolution closed. One settled past its closing time (a lapse,
 * or a fail found then) is marked when it was next read, which may be
 * days later, so the earlier of the two is when it really ended.
 */
const endedAt = sql<Date>`least(${resolutions.closedAt}, ${resolutions.closesAt})`;

/**
 * Written resolutions that closed after the last meeting began and by
 * this one's start, oldest first, with their counts. Withdrawn and open
 * ones stay out, and so do the note and who declared an interest.
 */
async function resolutionsSince(
  db: Executor,
  workspaceId: string,
  meeting: { id: string; startsAt: Date },
): Promise<MinutesResolution[]> {
  const since = await lastMeetingStart(db, workspaceId, meeting);
  const instant = (at: Date) => sql`${at.toISOString()}::timestamptz`;
  const bounds: SQL[] = [
    eq(resolutions.workspaceId, workspaceId),
    inArray(resolutions.state, ['passed', 'failed', 'lapsed']),
    lte(endedAt, instant(meeting.startsAt)),
    ...(since ? [gt(endedAt, instant(since))] : []),
  ];
  const rows = await db
    .select({
      id: resolutions.id,
      text: resolutions.text,
      state: resolutions.state,
      rule: resolutions.rule,
      // Read back as the column reads, a Date.
      endedAt: sql<Date>`${endedAt}`.mapWith(resolutions.closesAt),
    })
    .from(resolutions)
    .where(and(...bounds))
    .orderBy(asc(endedAt), asc(resolutions.createdAt))
    .limit(MINUTES_RESOLUTIONS_MAX);
  if (rows.length === 0) return [];
  const seats = await db
    .select({
      resolutionId: resolutionSeats.resolutionId,
      answer: resolutionSeats.answer,
      declared: resolutionSeats.declared,
    })
    .from(resolutionSeats)
    .where(
      and(
        eq(resolutionSeats.workspaceId, workspaceId),
        inArray(
          resolutionSeats.resolutionId,
          rows.map((row) => row.id),
        ),
      ),
    );
  return rows.map((row) => {
    const {
      agree,
      disagree,
      abstain,
      declared,
      seats: count,
    } = resolutionCounts(
      row.rule,
      seats.filter((seat) => seat.resolutionId === row.id),
    );
    return {
      text: row.text,
      state: row.state as MinutesResolution['state'],
      closedAt: row.endedAt.toISOString(),
      rule: row.rule,
      counts: { agree, disagree, abstain, declared, seats: count },
    };
  });
}

/**
 * Who sent apologies, by name: those who said no to the meeting before it
 * began and were not marked present. An answer with no time, or one given
 * once it had begun, is no apology. Only people who are members of the
 * workspace now, as the seats count only members: someone who has left
 * is not named.
 */
async function apologiesFor(
  db: Executor,
  workspaceId: string,
  meeting: { id: string; startsAt: Date },
  present: ReadonlySet<string>,
): Promise<{ userId: string; name: string }[]> {
  const rows = await db
    .select({ userId: users.id, name: users.name })
    .from(meetingAttendees)
    .innerJoin(
      meetings,
      and(eq(meetings.id, meetingAttendees.meetingId), eq(meetings.workspaceId, workspaceId)),
    )
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, meetingAttendees.userId),
        memberNow(),
      ),
    )
    .innerJoin(users, eq(users.id, meetingAttendees.userId))
    .where(
      and(
        eq(meetingAttendees.meetingId, meeting.id),
        eq(meetingAttendees.response, 'no'),
        lt(meetingAttendees.respondedAt, meeting.startsAt),
      ),
    )
    .orderBy(asc(users.name), asc(users.id));
  return rows.filter((row) => !present.has(row.userId));
}

/**
 * Who held a voting seat on the meeting's day (`day`) and was neither
 * present nor sent apologies, by name, sorted as the present are. Empty
 * when no voting seat is held: there is no invite list to guess from.
 */
async function absentFrom(
  db: Executor,
  workspaceId: string,
  day: string,
  accounted: ReadonlySet<string>,
): Promise<string[]> {
  const held = await votingSeats(db, workspaceId, day);
  const missing = [
    ...new Set(
      held.flatMap((seat) =>
        seat.userId !== null && !accounted.has(seat.userId) ? [seat.userId] : [],
      ),
    ),
  ];
  if (missing.length === 0) return [];
  const rows = await db
    .select({ name: users.name })
    .from(users)
    .where(inArray(users.id, missing))
    .orderBy(asc(users.name), asc(users.id));
  return rows.map((row) => row.name);
}

/** Present, apologies and absent, by name, each a person at most once. */
async function attendanceOf(
  db: Executor,
  workspaceId: string,
  meeting: { id: string; startsAt: Date },
  present: readonly { userId: string }[],
) {
  const here = new Set(present.map((person) => person.userId));
  const sorry = await apologiesFor(db, workspaceId, meeting, here);
  const accounted = new Set([...here, ...sorry.map((person) => person.userId)]);
  const absent = await absentFrom(db, workspaceId, seatToday(meeting.startsAt), accounted);
  return { apologies: sorry.map((person) => person.name), absent };
}

/** The meeting's record, read for `viewer` (the drafter). */
export async function meetingRecord(
  db: Executor,
  workspaceId: string,
  meetingId: string,
  viewer: Viewer,
): Promise<{ meeting: MeetingRow; record: MinutesRecord }> {
  const [row] = await db
    .select({
      id: meetings.id,
      title: meetings.title,
      organizerId: meetings.organizerId,
      canceledAt: meetings.canceledAt,
      startsAt: meetings.startsAt,
      timeZone: meetings.timeZone,
      agenda: meetings.agenda,
      notes: meetings.notes,
      committee: committees.name,
      ...noticeColumns,
    })
    .from(meetings)
    .innerJoin(workspaces, eq(workspaces.id, meetings.workspaceId))
    .leftJoin(
      committees,
      and(eq(committees.id, meetings.committeeId), eq(committees.workspaceId, workspaceId)),
    )
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)));
  if (!row) throw ApiError.notFound('Meeting not found');
  const meeting: MeetingRow = {
    id: row.id,
    title: row.title,
    organizerId: row.organizerId,
    canceledAt: row.canceledAt,
  };
  // Seats as they were held on the meeting's day, for quorum and the movers.
  const [board, decided, agendaItems, resolved, proxies] = await Promise.all([
    motionsBoard(db, workspaceId, meeting, viewer, seatToday(row.startsAt)),
    decidedAt(db, workspaceId, meetingId),
    agendaItemsOf(db, workspaceId, meetingId),
    resolutionsSince(db, workspaceId, row),
    proxyVotesRecord(db, workspaceId, meetingId),
  ]);
  const attendance = await attendanceOf(db, workspaceId, row, board.present);
  const { votingSeats: seatCount, present, needed, met } = board.quorum;
  return {
    meeting,
    record: {
      title: row.title,
      committee: row.committee,
      startsAt: row.startsAt.toISOString(),
      timeZone: row.timeZone,
      agenda: row.agenda,
      agendaItems,
      notes: row.notes,
      present: board.present.map((person) => person.name),
      ...attendance,
      // Seats a proxy voted for at this meeting: never the instructions.
      proxies,
      quorum: { votingSeats: seatCount, present, needed, met },
      shortNotice: shortNoticeOf(row),
      motions: inOrder(board.motions).map(recorded),
      decisions: decided,
      resolutions: resolved,
    },
  };
}
