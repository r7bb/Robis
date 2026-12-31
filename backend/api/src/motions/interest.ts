import { motionBallots, motionInterests, motionVotes, type Tx } from '@robis/database';
import { motionClosed } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { type Actor, assertOpen, type Context, event, seatActing } from './common.ts';
import { meetingIn, motionIn, votingSeats } from './store.ts';

/**
 * Interests declared on a motion (a conflict of interest): a holder of a
 * voting seat says the seat has a stake in it, with a short note if
 * wanted, and so the seat does not vote on it. Declared while the motion
 * is open and before the seat votes, once, and never taken back. Being
 * marked present is not needed: saying so early is the point. The motion
 * is held for update, so a declaration and a vote from the same seat
 * never both go in: votes hold it shared, and whichever comes second sees
 * the first.
 */

/** Whether a seat has a declared interest on a motion. */
export async function hasDeclared(
  tx: Tx,
  workspaceId: string,
  motionId: string,
  seatId: string,
): Promise<boolean> {
  const [row] = await tx
    .select({ seatId: motionInterests.seatId })
    .from(motionInterests)
    .where(
      and(
        eq(motionInterests.workspaceId, workspaceId),
        eq(motionInterests.motionId, motionId),
        eq(motionInterests.seatId, seatId),
      ),
    );
  return Boolean(row);
}

/** Whether a seat has voted on a motion, in a roll call or a secret ballot. */
async function hasVoted(tx: Tx, workspaceId: string, motionId: string, seatId: string) {
  const [[vote], [ballot]] = await Promise.all([
    tx
      .select({ seatId: motionVotes.seatId })
      .from(motionVotes)
      .where(
        and(
          eq(motionVotes.workspaceId, workspaceId),
          eq(motionVotes.motionId, motionId),
          eq(motionVotes.seatId, seatId),
        ),
      ),
    tx
      .select({ seatId: motionBallots.seatId })
      .from(motionBallots)
      .where(
        and(
          eq(motionBallots.workspaceId, workspaceId),
          eq(motionBallots.motionId, motionId),
          eq(motionBallots.seatId, seatId),
        ),
      ),
  ]);
  return Boolean(vote ?? ballot);
}

/**
 * Declare an interest on a motion for a voting seat the viewer holds.
 * The trail says which seat and whether a note was given; the note itself
 * stays in the declaration, where everyone who reads the meeting sees it.
 */
export async function declareInterest(
  tx: Tx,
  actor: Actor,
  ctx: Context & { motionId: string; seatId?: string; note?: string | null },
): Promise<string> {
  const { workspaceId, viewer } = ctx;
  const motion = await motionIn(tx, workspaceId, ctx.motionId, { lock: 'update' });
  assertOpen(await meetingIn(tx, workspaceId, motion.meetingId));
  const seat = seatActing(await votingSeats(tx, workspaceId, ctx.today), viewer, ctx.seatId);
  if (motionClosed(motion.state)) {
    throw ApiError.conflict('An interest is declared while the motion is open', 'not_open');
  }
  if (await hasVoted(tx, workspaceId, motion.id, seat.seatId)) {
    throw ApiError.conflict(
      'That seat has voted on this motion, so it no longer declares an interest on it',
      'already_voted',
    );
  }
  const note = ctx.note ?? null;
  const [declared] = await tx
    .insert(motionInterests)
    .values({ motionId: motion.id, workspaceId, seatId: seat.seatId, userId: viewer.id, note })
    .onConflictDoNothing()
    .returning({ seatId: motionInterests.seatId });
  if (!declared) {
    throw ApiError.conflict(
      'That seat has already declared an interest on this motion',
      'already_declared',
    );
  }
  await event(tx, actor, workspaceId, motion, {
    eventType: 'motion.interest_declared',
    seatId: seat.seatId,
    seat: seat.seatName,
    withNote: note !== null,
  });
  return motion.meetingId;
}
