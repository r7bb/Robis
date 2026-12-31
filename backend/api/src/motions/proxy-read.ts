import {
  auditEvents,
  type Executor,
  meetingProxies,
  meetings,
  motionBallots,
  motions,
  motionVotes,
  seats,
  users,
  workspaces,
} from '@robis/database';
import { can, type MotionsBoard, meetingOver, proxyDay } from '@robis/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import type { Viewer, VotingSeat } from './store.ts';

/**
 * Proxies at a meeting, read (organization mode): whether the workspace
 * allows them, which seats vote by proxy and through whom, and where the
 * reader stands. Instructions are read only by the holder who appointed,
 * the proxy, and owners and admins; never by an agent. Every query is
 * held to the workspace.
 */

/** When a meeting runs, for whether a proxy may still be named for it. */
export type MeetingTimes = {
  title: string;
  startsAt: Date;
  lastStartsAt: Date;
  durationMinutes: number;
  canceledAt: Date | null;
};

/** This workspace's meeting's times, or a 404 for any other. */
export async function meetingTimes(
  db: Executor,
  workspaceId: string,
  meetingId: string,
): Promise<MeetingTimes> {
  const [row] = await db
    .select({
      title: meetings.title,
      startsAt: meetings.startsAt,
      lastStartsAt: meetings.lastStartsAt,
      durationMinutes: meetings.durationMinutes,
      canceledAt: meetings.canceledAt,
    })
    .from(meetings)
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)));
  if (!row) throw ApiError.notFound('Meeting not found');
  return row;
}

/** Whether the workspace allows proxies now: off unless an owner or admin turned it on. */
export async function proxiesAllowedIn(db: Executor, workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ allowProxies: workspaces.allowProxies })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  return row?.allowProxies === true;
}

/** The meeting's proxies, by seat name, with the proxy's name. */
async function proxiesAt(db: Executor, workspaceId: string, meetingId: string) {
  return db
    .select({
      seatId: meetingProxies.seatId,
      seatName: seats.name,
      appointedBy: meetingProxies.appointedBy,
      proxyUserId: meetingProxies.proxyUserId,
      proxyName: users.name,
      instructions: meetingProxies.instructions,
    })
    .from(meetingProxies)
    .innerJoin(seats, and(eq(seats.id, meetingProxies.seatId), eq(seats.workspaceId, workspaceId)))
    .innerJoin(users, eq(users.id, meetingProxies.proxyUserId))
    .where(
      and(eq(meetingProxies.workspaceId, workspaceId), eq(meetingProxies.meetingId, meetingId)),
    )
    .orderBy(asc(seats.name), asc(seats.id));
}

/**
 * The seats that have voted on any of the meeting's motions, in a roll
 * call or a secret ballot: their proxy is fixed from then on.
 */
export async function seatsThatVoted(
  db: Executor,
  workspaceId: string,
  meetingId: string,
): Promise<Set<string>> {
  const ofMeeting = (motionId: typeof motionVotes.motionId | typeof motionBallots.motionId) =>
    and(
      eq(motions.id, motionId),
      eq(motions.workspaceId, workspaceId),
      eq(motions.meetingId, meetingId),
    );
  const [votes, ballots] = await Promise.all([
    db
      .select({ seatId: motionVotes.seatId })
      .from(motionVotes)
      .innerJoin(motions, ofMeeting(motionVotes.motionId))
      .where(eq(motionVotes.workspaceId, workspaceId)),
    db
      .select({ seatId: motionBallots.seatId })
      .from(motionBallots)
      .innerJoin(motions, ofMeeting(motionBallots.motionId))
      .where(eq(motionBallots.workspaceId, workspaceId)),
  ]);
  return new Set([...votes, ...ballots].map((row) => row.seatId));
}

/**
 * The seats whose vote at the meeting a proxy actually cast, from the
 * trail (`motion.vote_cast` with `byProxy`): what happened, not who
 * could vote by proxy now.
 */
async function seatsVotedByProxy(db: Executor, workspaceId: string, meetingId: string) {
  const rows = await db
    .selectDistinct({ seatId: sql<string>`${auditEvents.payload}::jsonb ->> 'seatId'` })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.workspaceId, workspaceId),
        eq(auditEvents.entityType, 'motion'),
        eq(auditEvents.eventType, 'motion.vote_cast'),
        sql`${auditEvents.payload}::jsonb ->> 'meetingId' = ${meetingId}`,
        sql`${auditEvents.payload}::jsonb ->> 'byProxy' = 'true'`,
      ),
    );
  return new Set(rows.map((row) => row.seatId));
}

/** For the minutes: each seat a proxy voted for at the meeting, and who. */
export async function proxyVotesRecord(db: Executor, workspaceId: string, meetingId: string) {
  const [voted, list] = await Promise.all([
    seatsVotedByProxy(db, workspaceId, meetingId),
    proxiesAt(db, workspaceId, meetingId),
  ]);
  return list
    .filter((one) => voted.has(one.seatId))
    .map((one) => ({ seatName: one.seatName, proxyName: one.proxyName }));
}

type Held = { held: readonly VotingSeat[]; people: readonly { userId: string }[] };

/**
 * The seats voting by proxy now, for a chair's count: proxies are
 * allowed, the seat's holder today is the one who appointed and is not
 * present, and the proxy is present and holds a voting seat today.
 */
export async function seatsVotingByProxy(
  db: Executor,
  workspaceId: string,
  meetingId: string,
  { held, people }: Held,
): Promise<string[]> {
  if (!(await proxiesAllowedIn(db, workspaceId))) return [];
  const here = new Set(people.map((person) => person.userId));
  const holderOf = new Map(held.map((seat) => [seat.seatId, seat.userId]));
  const holders = new Set(held.map((seat) => seat.userId));
  const list = await proxiesAt(db, workspaceId, meetingId);
  return list
    .filter(
      (one) =>
        holderOf.get(one.seatId) === one.appointedBy &&
        !here.has(one.appointedBy) &&
        here.has(one.proxyUserId) &&
        holders.has(one.proxyUserId),
    )
    .map((one) => one.seatId);
}

/** Names of these people, by id. */
async function namesOf(db: Executor, ids: readonly string[]) {
  if (ids.length === 0) return [];
  return db
    .select({ userId: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, [...ids]))
    .orderBy(asc(users.name), asc(users.id));
}

/**
 * The proxy parts of a meeting's board, as `viewer` reads them, with the
 * seats held `today` and who is present (`Held`). The seats a proxy may
 * be named for, and by whom, are those held on the meeting's day.
 */
export async function proxyParts(
  db: Executor,
  ctx: { workspaceId: string; meetingId: string; viewer: Viewer; today: string },
  now: Held,
  votingSeatsOn: (day: string) => Promise<VotingSeat[]>,
): Promise<MotionsBoard['proxies']> {
  const { workspaceId, meetingId, viewer } = ctx;
  const [times, allowed, list, voted] = await Promise.all([
    meetingTimes(db, workspaceId, meetingId),
    proxiesAllowedIn(db, workspaceId),
    proxiesAt(db, workspaceId, meetingId),
    seatsThatVoted(db, workspaceId, meetingId),
  ]);
  const open = allowed && !times.canceledAt && !meetingOver(times);
  const day = proxyDay(times.startsAt);
  const onDay = day === ctx.today ? now.held : await votingSeatsOn(day);
  const here = new Set(now.people.map((person) => person.userId));
  const readsAll = !viewer.agent && can(viewer.role, 'workspace:update');
  const appointable = viewer.agent
    ? []
    : onDay
        .filter((seat) => seat.userId === viewer.id)
        .map((seat) => ({ id: seat.seatId, name: seat.seatName }));
  const others = [
    ...new Set(
      onDay.flatMap((seat) => (seat.userId && seat.userId !== viewer.id ? [seat.userId] : [])),
    ),
  ];
  const choices = open && appointable.length > 0 ? await namesOf(db, others) : [];
  return {
    allowed,
    open,
    seats: list.map((one) => {
      const reads =
        !viewer.agent &&
        (readsAll || one.appointedBy === viewer.id || one.proxyUserId === viewer.id);
      return {
        seatId: one.seatId,
        seatName: one.seatName,
        proxy: { userId: one.proxyUserId, name: one.proxyName },
        inUse: !here.has(one.appointedBy),
        locked: voted.has(one.seatId),
        yours: !viewer.agent && one.appointedBy === viewer.id,
        instructions: reads ? one.instructions : null,
      };
    }),
    appointable,
    choices,
    voteFor: viewer.agent
      ? []
      : list
          .filter((one) => one.proxyUserId === viewer.id)
          .map((one) => ({
            seatId: one.seatId,
            seatName: one.seatName,
            inUse: !here.has(one.appointedBy),
          })),
  };
}
