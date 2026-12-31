import {
  decisions,
  type Executor,
  meetingCheckIns,
  meetingPresence,
  meetings,
  minutes,
  motionBallots,
  motionInterests,
  motions,
  motionTotals,
  motionVotes,
  quorumRules,
  seatHolders,
  seats,
  users,
} from '@robis/database';
import {
  can,
  castByHolders,
  decisionKey,
  type InterestWatch,
  isUuid,
  type MotionMethod,
  type MotionState,
  type MotionsBoard,
  type MotionTotals,
  type MotionVote,
  QUORUM_DEFAULT,
  type QuorumRule,
  quorumOf,
  type Role,
  showsBreakdown,
} from '@robis/shared';
import { and, asc, eq, getTableColumns, inArray, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { ApiError } from '../errors.ts';
import { motionHints, watchListOf } from '../interests/hints.ts';
import { proxyParts } from './proxy-read.ts';

/**
 * Motions read for the API (O4): a meeting's motions as the reader sees
 * them, with attendance, quorum, the interests seats declared on them,
 * the seats voting by proxy, the reader's voting seats and, for the
 * reader alone, the names from their register of interests each mentions. Every query
 * is held to the workspace. A secret ballot is read as totals only, and
 * only once closed; with fewer than three votes not even those.
 */

/** Who is reading or acting. */
export type Viewer = { id: string; role: Role; agent: boolean };

export type MeetingRow = {
  id: string;
  title: string;
  organizerId: string | null;
  canceledAt: Date | null;
};

export type MotionRow = typeof motions.$inferSelect;

/** This workspace's meeting, or a 404 for any other. */
export async function meetingIn(
  db: Executor,
  workspaceId: string,
  meetingId: string,
): Promise<MeetingRow> {
  if (!isUuid(meetingId)) throw ApiError.notFound('Meeting not found');
  const [row] = await db
    .select({
      id: meetings.id,
      title: meetings.title,
      organizerId: meetings.organizerId,
      canceledAt: meetings.canceledAt,
    })
    .from(meetings)
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)));
  if (!row) throw ApiError.notFound('Meeting not found');
  return row;
}

/**
 * This workspace's motion, or a 404 for any other; locked when asked: for
 * update by a change to it, or shared by a vote, so votes go in side by
 * side while closing the vote waits for them (and they for it).
 */
export async function motionIn(
  db: Executor,
  workspaceId: string,
  motionId: string,
  { lock }: { lock?: 'update' | 'share' } = {},
): Promise<MotionRow> {
  if (!isUuid(motionId)) throw ApiError.notFound('Motion not found');
  const query = db
    .select()
    .from(motions)
    .where(and(eq(motions.id, motionId), eq(motions.workspaceId, workspaceId)));
  const [row] = lock ? await query.for(lock) : await query;
  if (!row) throw ApiError.notFound('Motion not found');
  return row;
}

/**
 * A motion locked for update, its parent first when it is an amendment:
 * every write that holds both takes them in this order (parent, then
 * child), so a withdrawal of a motion and the close of its amendment
 * never wait on each other in a circle. The parent link never changes,
 * so it is read before either lock.
 */
export async function motionFamily(
  db: Executor,
  workspaceId: string,
  motionId: string,
): Promise<{ motion: MotionRow; parent: MotionRow | null }> {
  const first = await motionIn(db, workspaceId, motionId);
  const parent = first.parentMotionId
    ? await motionIn(db, workspaceId, first.parentMotionId, { lock: 'update' })
    : null;
  const motion = await motionIn(db, workspaceId, motionId, { lock: 'update' });
  return { motion, parent };
}

/**
 * The meeting's chair: its organiser (who may manage their own meetings),
 * or anyone who may manage any meeting (an admin). Never an agent.
 */
export function isChair(meeting: MeetingRow, viewer: Viewer): boolean {
  if (viewer.agent) return false;
  if (meeting.organizerId !== null && meeting.organizerId === viewer.id) {
    return can(viewer.role, 'meeting:manage_own');
  }
  return can(viewer.role, 'meeting:manage_any');
}

/** A voting seat in use, held today, with its holder. */
export type VotingSeat = { seatId: string; seatName: string; userId: string | null };

/**
 * The workspace's voting seats held on `today` by a person, by name. A
 * seat an agent holds (the API never gives one, but an import might) is
 * left out: it neither votes nor counts toward quorum.
 */
export async function votingSeats(
  db: Executor,
  workspaceId: string,
  today: string,
): Promise<VotingSeat[]> {
  const rows = await db
    .select({ id: seats.id, name: seats.name })
    .from(seats)
    .where(
      and(eq(seats.workspaceId, workspaceId), eq(seats.voting, true), isNull(seats.archivedAt)),
    )
    .orderBy(asc(seats.name), asc(seats.id));
  if (rows.length === 0) return [];
  const holders = await seatHolders(
    db,
    workspaceId,
    today,
    rows.map((row) => row.id),
  );
  const people = await humans(
    db,
    [...holders.values()].map((holder) => holder.userId),
  );
  return rows
    .filter((row) => people.has(holders.get(row.id)?.userId ?? ''))
    .map((row) => ({ seatId: row.id, seatName: row.name, userId: holders.get(row.id)!.userId }));
}

/** Which of these accounts are people, not agents. */
async function humans(db: Executor, ids: readonly (string | null)[]): Promise<Set<string>> {
  const wanted = ids.filter((id): id is string => id !== null);
  if (wanted.length === 0) return new Set();
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.id, wanted), eq(users.kind, 'human')));
  return new Set(rows.map((row) => row.id));
}

/** The workspace's quorum rule: a majority of voting seats unless set. */
async function quorumRuleOf(db: Executor, workspaceId: string): Promise<QuorumRule> {
  const [row] = await db
    .select({ kind: quorumRules.kind, value: quorumRules.value })
    .from(quorumRules)
    .where(eq(quorumRules.workspaceId, workspaceId));
  if (!row || row.kind === 'majority' || row.value === null) return QUORUM_DEFAULT;
  return { kind: row.kind, value: row.value };
}

/** Who is marked present at a meeting, by name. */
async function presentAt(db: Executor, workspaceId: string, meetingId: string) {
  return db
    .select({ userId: meetingPresence.userId, name: users.name })
    .from(meetingPresence)
    .innerJoin(users, eq(users.id, meetingPresence.userId))
    .where(
      and(eq(meetingPresence.workspaceId, workspaceId), eq(meetingPresence.meetingId, meetingId)),
    )
    .orderBy(asc(users.name), asc(users.id));
}

/** Quorum at a meeting now: voting seats whose holder today is marked present. */
export async function quorumAt(
  db: Executor,
  workspaceId: string,
  meetingId: string,
  today: string,
) {
  const [rule, held, people] = await Promise.all([
    quorumRuleOf(db, workspaceId),
    votingSeats(db, workspaceId, today),
    presentAt(db, workspaceId, meetingId),
  ]);
  const here = new Set(people.map((person) => person.userId));
  const count = held.filter((seat) => seat.userId !== null && here.has(seat.userId)).length;
  return { rule, held, people, ...quorumOf(rule, held.length, count) };
}

const moverSeat = alias(seats, 'mover_seat');
const seconderSeat = alias(seats, 'seconder_seat');
const mover = alias(users, 'mover');
const seconder = alias(users, 'seconder');

type Listed = MotionRow & {
  moverSeatName: string | null;
  moverName: string | null;
  seconderSeatName: string | null;
  seconderName: string | null;
};

/** What a closed vote shows: adopted or not, and the totals only when they may be shown. */
function resultOf(state: MotionState, method: MotionMethod | null, totals?: MotionTotals) {
  if ((state !== 'adopted' && state !== 'failed') || !method || !totals) return null;
  const shown = showsBreakdown(method, totals);
  return { adopted: state === 'adopted', totals: shown ? totals : null, tooFew: !shown };
}

/** The interests declared on the motions, oldest first, by seat, held to the workspace. */
function interestsOn(db: Executor, workspaceId: string, ids: string[]) {
  return db
    .select({
      motionId: motionInterests.motionId,
      seatId: motionInterests.seatId,
      seatName: seats.name,
      note: motionInterests.note,
      declaredAt: motionInterests.declaredAt,
    })
    .from(motionInterests)
    .innerJoin(seats, eq(seats.id, motionInterests.seatId))
    .where(
      and(eq(motionInterests.workspaceId, workspaceId), inArray(motionInterests.motionId, ids)),
    )
    .orderBy(asc(motionInterests.declaredAt), asc(seats.name), asc(seats.id));
}

/** The motions' votes, ballots, totals and declared interests, each held to the workspace. */
async function tallies(db: Executor, workspaceId: string, ids: string[]) {
  if (ids.length === 0) return { totals: [], votes: [], ballots: [], interests: [] };
  const [totals, votes, ballots, interests] = await Promise.all([
    db
      .select({
        motionId: motionTotals.motionId,
        yes: motionTotals.yes,
        no: motionTotals.no,
        abstain: motionTotals.abstain,
      })
      .from(motionTotals)
      .where(and(eq(motionTotals.workspaceId, workspaceId), inArray(motionTotals.motionId, ids))),
    db
      .select({
        motionId: motionVotes.motionId,
        seatId: motionVotes.seatId,
        seatName: seats.name,
        vote: motionVotes.vote,
      })
      .from(motionVotes)
      .innerJoin(seats, eq(seats.id, motionVotes.seatId))
      .where(and(eq(motionVotes.workspaceId, workspaceId), inArray(motionVotes.motionId, ids)))
      .orderBy(asc(seats.name), asc(seats.id)),
    db
      .select({ motionId: motionBallots.motionId, seatId: motionBallots.seatId })
      .from(motionBallots)
      .where(and(eq(motionBallots.workspaceId, workspaceId), inArray(motionBallots.motionId, ids))),
    interestsOn(db, workspaceId, ids),
  ]);
  return { totals, votes, ballots, interests };
}

/** The minutes motions approve or correct, with the meetings they record. */
type NamedMinutes = { meetingId: string; meetingTitle: string; documentId: string };

async function minutesNamed(db: Executor, workspaceId: string, ids: string[]) {
  if (ids.length === 0) return new Map<string, NamedMinutes>();
  const rows = await db
    .select({
      id: minutes.id,
      meetingId: meetings.id,
      meetingTitle: meetings.title,
      documentId: minutes.documentId,
    })
    .from(minutes)
    .innerJoin(
      meetings,
      and(eq(meetings.id, minutes.meetingId), eq(meetings.workspaceId, workspaceId)),
    )
    .where(and(eq(minutes.workspaceId, workspaceId), inArray(minutes.id, ids)));
  return new Map(rows.map(({ id, ...meeting }) => [id, meeting]));
}

/** The keys of the decisions motions became. */
async function decisionKeys(db: Executor, workspaceId: string, ids: string[]) {
  if (ids.length === 0) return new Map<string, string>();
  const rows = await db
    .select({ id: decisions.id, number: decisions.number })
    .from(decisions)
    .where(and(eq(decisions.workspaceId, workspaceId), inArray(decisions.id, ids)));
  return new Map(rows.map((row) => [row.id, decisionKey(row.number)]));
}

const group = <T extends { motionId: string }>(rows: readonly T[]) => {
  const out = new Map<string, T[]>();
  for (const row of rows) out.set(row.motionId, [...(out.get(row.motionId) ?? []), row]);
  return out;
};

/** A meeting's motions, oldest first, with what each shows the reader. */
async function motionsOf(
  db: Executor,
  workspaceId: string,
  meetingId: string,
  yours: { seatIds: ReadonlySet<string>; watch: readonly InterestWatch[] },
) {
  const rows: Listed[] = await db
    .select({
      ...getTableColumns(motions),
      moverSeatName: moverSeat.name,
      moverName: mover.name,
      seconderSeatName: seconderSeat.name,
      seconderName: seconder.name,
    })
    .from(motions)
    .leftJoin(moverSeat, eq(moverSeat.id, motions.movedBySeatId))
    .leftJoin(seconderSeat, eq(seconderSeat.id, motions.secondedBySeatId))
    .leftJoin(mover, eq(mover.id, motions.movedByUserId))
    .leftJoin(seconder, eq(seconder.id, motions.secondedByUserId))
    .where(and(eq(motions.workspaceId, workspaceId), eq(motions.meetingId, meetingId)))
    .orderBy(asc(motions.createdAt), asc(motions.id));
  const ids = rows.map((row) => row.id);
  const decisionIds = rows.flatMap((row) => (row.decisionId ? [row.decisionId] : []));
  const minutesIds = [...new Set(rows.flatMap((row) => (row.minutesId ? [row.minutesId] : [])))];
  const [{ totals, votes, ballots, interests }, keys, named] = await Promise.all([
    tallies(db, workspaceId, ids),
    decisionKeys(db, workspaceId, decisionIds),
    minutesNamed(db, workspaceId, minutesIds),
  ]);
  const totalsBy = new Map(totals.map(({ motionId, ...counted }) => [motionId, counted]));
  const cast = { votesBy: group(votes), ballotsBy: group(ballots), yourSeatIds: yours.seatIds };
  const declaredBy = group(interests);
  const hintsBy = motionHints(yours.watch, rows);
  return rows.map((row) => {
    const decisionKeyOf = row.decisionId ? keys.get(row.decisionId) : undefined;
    return {
      id: row.id,
      parentMotionId: row.parentMotionId,
      text: row.text,
      originalText: row.originalText,
      state: row.state,
      method: row.method,
      movedBy: { seatId: row.movedBySeatId, seatName: row.moverSeatName, name: row.moverName },
      secondedBy: row.secondedBySeatId
        ? { seatId: row.secondedBySeatId, seatName: row.seconderSeatName, name: row.seconderName }
        : null,
      result: resultOf(row.state, row.method, totalsBy.get(row.id)),
      ...votesShown(row, cast),
      interests: (declaredBy.get(row.id) ?? []).map(({ seatId, seatName, note, declaredAt }) => ({
        seatId,
        seatName,
        note,
        declaredAt,
      })),
      yourInterestHints: hintsBy.get(row.id) ?? [],
      decision: row.decisionId && decisionKeyOf ? { id: row.decisionId, key: decisionKeyOf } : null,
      minutes: minutesLink(row, named),
      consentAgenda: row.consentAgenda,
      openedAt: row.openedAt,
      closedAt: row.closedAt,
      createdAt: row.createdAt,
    };
  });
}

/**
 * The minutes a motion approves or corrects, while they are there, with
 * the hash it names and a correction's text, whole: what a vote on it
 * would make them, for everyone who reads the meeting.
 */
function minutesLink(row: MotionRow, named: Map<string, NamedMinutes>) {
  const found = row.minutesId ? named.get(row.minutesId) : undefined;
  if (!row.minutesId || !row.minutesAction || !row.minutesTextHash || !found) return null;
  return {
    id: row.minutesId,
    action: row.minutesAction,
    ...found,
    text: row.minutesText,
    textHash: row.minutesTextHash,
  };
}

type Cast = {
  votesBy: Map<string, { seatId: string; seatName: string; vote: MotionVote }[]>;
  ballotsBy: Map<string, { seatId: string }[]>;
  yourSeatIds: ReadonlySet<string>;
};

/**
 * What a motion shows of the votes cast: a roll call's votes by seat; how
 * many seats have voted while a roll call or ballot is open; and which of
 * the reader's seats have. A secret ballot is read only as seats that
 * voted, which hold no choice.
 */
function votesShown(row: MotionRow, { votesBy, ballotsBy, yourSeatIds }: Cast) {
  if (!castByHolders(row.method)) return { rollCall: null, votedCount: null, yourSeatsVoted: [] };
  const rollCall = row.method === 'roll_call' ? (votesBy.get(row.id) ?? []) : null;
  const voted: { seatId: string }[] = rollCall ?? ballotsBy.get(row.id) ?? [];
  return {
    rollCall: rollCall?.map(({ seatId, seatName, vote }) => ({ seatId, seatName, vote })) ?? null,
    votedCount: row.state === 'voting' ? voted.length : null,
    yourSeatsVoted: voted.filter((one) => yourSeatIds.has(one.seatId)).map((one) => one.seatId),
  };
}

/** Whether check-in takes codes now: opened, not closed, not run out, the meeting not called off. */
async function checkInState(
  db: Executor,
  workspaceId: string,
  meeting: MeetingRow,
): Promise<{ open: boolean; expiresAt: Date | null }> {
  const [row] = await db
    .select({
      expiresAt: meetingCheckIns.expiresAt,
      open: sql<boolean>`(${meetingCheckIns.closedAt} is null and ${meetingCheckIns.expiresAt} > now())`,
    })
    .from(meetingCheckIns)
    .where(
      and(eq(meetingCheckIns.workspaceId, workspaceId), eq(meetingCheckIns.meetingId, meeting.id)),
    );
  if (!row?.open || meeting.canceledAt) return { open: false, expiresAt: null };
  return { open: true, expiresAt: row.expiresAt };
}

/** A meeting's motions board, as the reader sees it on `today`. */
export async function motionsBoard(
  db: Executor,
  workspaceId: string,
  meeting: MeetingRow,
  viewer: Viewer,
  today: string,
): Promise<MotionsBoard> {
  const [quorum, checkIn] = await Promise.all([
    quorumAt(db, workspaceId, meeting.id, today),
    checkInState(db, workspaceId, meeting),
  ]);
  const yours = quorum.held.filter((seat) => seat.userId === viewer.id && !viewer.agent);
  const [proxies, watch] = await Promise.all([
    proxyParts(db, { workspaceId, meetingId: meeting.id, viewer, today }, quorum, (day) =>
      votingSeats(db, workspaceId, day),
    ),
    watchListOf(db, workspaceId, viewer),
  ]);
  // The seats you vote for: your own, and those whose proxy you hold here.
  const list = await motionsOf(db, workspaceId, meeting.id, {
    seatIds: new Set([
      ...yours.map((seat) => seat.seatId),
      ...proxies.voteFor.map((seat) => seat.seatId),
    ]),
    watch,
  });
  return {
    motions: list,
    present: quorum.people,
    quorum: {
      rule: quorum.rule,
      votingSeats: quorum.votingSeats,
      present: quorum.present,
      needed: quorum.needed,
      met: quorum.met,
    },
    checkIn,
    proxies,
    you: {
      chair: isChair(meeting, viewer),
      seats: yours.map((seat) => ({ id: seat.seatId, name: seat.seatName })),
      present: !viewer.agent && quorum.people.some((person) => person.userId === viewer.id),
    },
  };
}
