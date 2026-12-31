import {
  motionBallots,
  motionInterests,
  motions,
  motionTotals,
  motionVotes,
  type Tx,
} from '@robis/database';
import {
  castByHolders,
  countedByChair,
  type Locale,
  MOTION_MIN_VOTES_SHOWN,
  type MotionMethod,
  type MotionTotals,
  type MotionVote,
  motionAdopted,
  secretBallotTooFew,
  showsBreakdown,
  votesCast,
} from '@robis/shared';
import { and, count, eq, inArray, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { type MinutesChanged, settleMinutes } from '../minutes/write.ts';
import type { ProofKeys } from '../proofs/signing.ts';
import { adoptAsDecision } from './adopt.ts';
import {
  type Actor,
  assertOpen,
  assertPresent,
  type Context,
  chairing,
  event,
  noQuorum,
  seatActing,
} from './common.ts';
import { hasDeclared } from './interest.ts';
import { type MotionRow, meetingIn, motionIn, quorumAt, votingSeats } from './store.ts';

/**
 * Votes on a motion (O4): cast, closed or voided. A seat votes once (a
 * primary key, not a check first), only while its holder is marked
 * present, and never once the seat declared an interest on it; a secret
 * ballot stores who voted apart from what they chose and never the two
 * together, and is not closed with fewer than three ballots, only
 * voided, which deletes it all unread.
 */

/** Add one vote to a motion's totals, as one statement, so two votes never race. */
function countIn(tx: Tx, workspaceId: string, motionId: string, vote: MotionVote) {
  const column = { yes: motionTotals.yes, no: motionTotals.no, abstain: motionTotals.abstain }[
    vote
  ];
  return tx
    .update(motionTotals)
    .set({ [vote]: sql`${column} + 1` })
    .where(and(eq(motionTotals.motionId, motionId), eq(motionTotals.workspaceId, workspaceId)));
}

const alreadyVoted = () => ApiError.conflict('That seat has voted on this motion', 'already_voted');

/**
 * Vote once for a voting seat, in a roll call or a secret ballot. The
 * motion is held shared, so votes go in side by side and closing waits.
 * A roll call stores the seat's vote; a secret ballot stores only that
 * the seat voted, and adds the vote to the totals in the same transaction.
 */
export async function castVote(
  tx: Tx,
  actor: Actor,
  ctx: Context & { motionId: string; vote: MotionVote; seatId?: string },
): Promise<string> {
  const { workspaceId, viewer } = ctx;
  const motion = await motionIn(tx, workspaceId, ctx.motionId, { lock: 'share' });
  const meeting = await meetingIn(tx, workspaceId, motion.meetingId);
  assertOpen(meeting);
  const seat = seatActing(await votingSeats(tx, workspaceId, ctx.today), viewer, ctx.seatId);
  if (motion.state !== 'voting' || !castByHolders(motion.method)) {
    throw ApiError.conflict('This motion is not taking votes', 'not_voting');
  }
  if (await hasDeclared(tx, workspaceId, motion.id, seat.seatId)) {
    throw ApiError.conflict(
      'That seat declared an interest on this motion, so it does not vote on it',
      'declared_interest',
    );
  }
  await assertPresent(tx, workspaceId, meeting.id, viewer.id);
  const about = { method: motion.method, seatId: seat.seatId, seat: seat.seatName };
  if (motion.method === 'roll_call') {
    const [cast] = await tx
      .insert(motionVotes)
      .values({
        motionId: motion.id,
        workspaceId,
        seatId: seat.seatId,
        userId: viewer.id,
        vote: ctx.vote,
      })
      .onConflictDoNothing()
      .returning({ seatId: motionVotes.seatId });
    if (!cast) throw alreadyVoted();
    await countIn(tx, workspaceId, motion.id, ctx.vote);
    await event(tx, actor, workspaceId, motion, {
      eventType: 'motion.vote_cast',
      ...about,
      vote: ctx.vote,
    });
    return motion.meetingId;
  }
  const [ballot] = await tx
    .insert(motionBallots)
    .values({ motionId: motion.id, workspaceId, seatId: seat.seatId })
    .onConflictDoNothing()
    .returning({ seatId: motionBallots.seatId });
  if (!ballot) throw alreadyVoted();
  await countIn(tx, workspaceId, motion.id, ctx.vote);
  // That the seat voted, never how.
  await event(tx, actor, workspaceId, motion, { eventType: 'motion.vote_cast', ...about });
  return motion.meetingId;
}

/** How many seats have cast a secret ballot on a motion. */
async function ballotsOn(tx: Tx, workspaceId: string, motionId: string) {
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(motionBallots)
    .where(and(eq(motionBallots.workspaceId, workspaceId), eq(motionBallots.motionId, motionId)));
  return n;
}

/**
 * Of the voting seats present, how many declared an interest on the
 * motion: they still count toward quorum, but cast no vote.
 */
async function declaredPresent(
  tx: Tx,
  workspaceId: string,
  motionId: string,
  presentSeatIds: readonly string[],
) {
  if (presentSeatIds.length === 0) return 0;
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(motionInterests)
    .where(
      and(
        eq(motionInterests.workspaceId, workspaceId),
        eq(motionInterests.motionId, motionId),
        inArray(motionInterests.seatId, [...presentSeatIds]),
      ),
    );
  return n;
}

/** A chair's count may not hold more votes than the seats present that may vote. */
async function assertCountFits(
  tx: Tx,
  ctx: { workspaceId: string; motionId: string; given: MotionTotals },
  quorum: Awaited<ReturnType<typeof quorumAt>>,
) {
  const here = new Set(quorum.people.map((person) => person.userId));
  const presentSeats = quorum.held
    .filter((seat) => seat.userId !== null && here.has(seat.userId))
    .map((seat) => seat.seatId);
  const declared = await declaredPresent(tx, ctx.workspaceId, ctx.motionId, presentSeats);
  const may = quorum.present - declared;
  if (votesCast(ctx.given) <= may) return;
  throw ApiError.badRequest(
    declared === 0
      ? `More votes than the ${quorum.present} voting seats present`
      : `More votes than the ${may} voting seats present that may vote: ${declared} of the ${quorum.present} present declared an interest`,
    'too_many_votes',
  );
}

/**
 * The totals to settle a vote by: counted from the votes cast (with
 * quorum still held, and a secret ballot only from three ballots), or
 * given by the chair, at most one vote per voting seat present that has
 * not declared an interest.
 */
async function settledTotals(
  tx: Tx,
  ctx: Context & { motion: MotionRow; method: MotionMethod; given?: MotionTotals },
): Promise<MotionTotals> {
  const { workspaceId, motion, method, given } = ctx;
  const quorum = await quorumAt(tx, workspaceId, motion.meetingId, ctx.today);
  if (!castByHolders(method)) {
    if (!given) throw ApiError.badRequest('Record the totals counted', 'totals_needed');
    await assertCountFits(tx, { workspaceId, motionId: motion.id, given }, quorum);
    await tx.insert(motionTotals).values({ motionId: motion.id, workspaceId, ...given });
    return given;
  }
  if (given) {
    throw ApiError.badRequest('This vote is counted from the votes cast', 'counted_from_votes');
  }
  if (!quorum.met) throw noQuorum(quorum);
  if (secretBallotTooFew(method, await ballotsOn(tx, workspaceId, motion.id))) {
    throw ApiError.conflict(
      `A secret ballot is closed once at least ${MOTION_MIN_VOTES_SHOWN} ballots are in; until then the chair may void it.`,
      'too_few_ballots',
    );
  }
  const [row] = await tx
    .select({ yes: motionTotals.yes, no: motionTotals.no, abstain: motionTotals.abstain })
    .from(motionTotals)
    .where(and(eq(motionTotals.motionId, motion.id), eq(motionTotals.workspaceId, workspaceId)));
  return row ?? { yes: 0, no: 0, abstain: 0 };
}

/** An adopted amendment's words become its motion's, the first words kept. */
async function amend(
  tx: Tx,
  actor: Actor,
  workspaceId: string,
  amendment: MotionRow,
  parent: MotionRow,
) {
  await tx
    .update(motions)
    .set({ text: amendment.text })
    .where(and(eq(motions.id, parent.id), eq(motions.workspaceId, workspaceId)));
  await event(
    tx,
    actor,
    workspaceId,
    { ...parent, text: amendment.text },
    {
      eventType: 'motion.amended',
      amendmentId: amendment.id,
      from: parent.text,
      to: amendment.text,
    },
  );
}

/** The meeting a closed vote was in, and the minutes it approved or corrected, if any. */
export type VoteClosed = { meetingId: string; minutes: MinutesChanged | null };

/**
 * Close the vote: the chair's. A simple majority of the votes cast adopts
 * it. An adopted amendment rewrites its motion; an adopted motion becomes
 * a decided decision, and one about minutes approves or corrects them
 * (signed with `keys`). A failed one is kept as it is.
 */
export async function closeVote(
  tx: Tx,
  actor: Actor,
  ctx: Context & { motionId: string; totals?: MotionTotals; locale: Locale; keys: ProofKeys },
): Promise<VoteClosed> {
  const { workspaceId } = ctx;
  const { motion, parent, meeting } = await chairing(tx, ctx);
  if (motion.state !== 'voting' || !motion.method) {
    throw ApiError.conflict('This motion is not being voted on', 'not_voting');
  }
  const method = motion.method;
  const totals = await settledTotals(tx, { ...ctx, motion, method, given: ctx.totals });
  const adopted = motionAdopted(totals);
  await tx
    .update(motions)
    .set({ state: adopted ? 'adopted' : 'failed', closedAt: new Date() })
    .where(and(eq(motions.id, motion.id), eq(motions.workspaceId, workspaceId)));
  // The numbers go in the record only when they may be shown; a count by
  // voice or hands says it was the chair's.
  const said = {
    method,
    ...(showsBreakdown(method, totals) ? { totals } : {}),
    ...(countedByChair(method) ? { countedBy: 'chair' } : {}),
  };
  if (!adopted) {
    await event(tx, actor, workspaceId, motion, { eventType: 'motion.failed', ...said });
    return { meetingId: motion.meetingId, minutes: null };
  }
  if (parent) {
    await amend(tx, actor, workspaceId, motion, parent);
    await event(tx, actor, workspaceId, motion, { eventType: 'motion.adopted', ...said });
    return { meetingId: motion.meetingId, minutes: null };
  }
  const minutes = motion.minutesId
    ? await settleMinutes(tx, actor, { workspaceId, motion, meeting, keys: ctx.keys })
    : null;
  const decision = await adoptAsDecision(tx, actor, {
    workspaceId,
    motion,
    meeting,
    viewer: ctx.viewer,
    method,
    totals,
    locale: ctx.locale,
  });
  await tx
    .update(motions)
    .set({ decisionId: decision.id })
    .where(and(eq(motions.id, motion.id), eq(motions.workspaceId, workspaceId)));
  await event(tx, actor, workspaceId, motion, {
    eventType: 'motion.adopted',
    ...said,
    decisionId: decision.id,
    key: decision.key,
  });
  return { meetingId: motion.meetingId, minutes };
}

/**
 * Void the vote under way: the chair's. Its votes, ballots and totals are
 * deleted unread and the motion goes back to debate, where the vote may
 * be called again. The record says how many seats had voted, never how.
 */
export async function voidVote(
  tx: Tx,
  actor: Actor,
  ctx: Context & { motionId: string },
): Promise<string> {
  const { workspaceId } = ctx;
  const { motion } = await chairing(tx, ctx);
  if (motion.state !== 'voting' || !motion.method) {
    throw ApiError.conflict('This motion is not being voted on', 'not_voting');
  }
  const ballots = await tx
    .delete(motionBallots)
    .where(and(eq(motionBallots.workspaceId, workspaceId), eq(motionBallots.motionId, motion.id)))
    .returning({ seatId: motionBallots.seatId });
  const votes = await tx
    .delete(motionVotes)
    .where(and(eq(motionVotes.workspaceId, workspaceId), eq(motionVotes.motionId, motion.id)))
    .returning({ seatId: motionVotes.seatId });
  await tx
    .delete(motionTotals)
    .where(and(eq(motionTotals.workspaceId, workspaceId), eq(motionTotals.motionId, motion.id)));
  await tx
    .update(motions)
    .set({ state: 'debating', method: null, openedAt: null })
    .where(and(eq(motions.id, motion.id), eq(motions.workspaceId, workspaceId)));
  await event(tx, actor, workspaceId, motion, {
    eventType: 'motion.vote_voided',
    method: motion.method,
    ballots: ballots.length + votes.length,
  });
  return motion.meetingId;
}
