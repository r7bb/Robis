import { type MotionSituation, type MotionState, motionClosed } from '@robis/shared';
import type { MessageKey } from '../../../lib/i18n/messages/en.ts';
import type { Board, Motion } from './use-motions.ts';

/**
 * The Motions section's plain logic (O4), kept apart from React: where the
 * viewer stands on a motion, for the helper beside it, and how the list is
 * ordered (each motion, then its amendments).
 */

export const STATE_LABEL: Record<MotionState, MessageKey> = {
  moved: 'motion.state.moved',
  seconded: 'motion.state.seconded',
  debating: 'motion.state.debating',
  voting: 'motion.state.voting',
  adopted: 'motion.state.adopted',
  failed: 'motion.state.failed',
  withdrawn: 'motion.state.withdrawn',
};

/** Where the viewer stands on one motion of the board. */
export function situationOf(motion: Motion, board: Board): MotionSituation {
  const mine = new Set(board.you.seats.map((seat) => seat.id));
  const amendments = board.motions.filter((m) => m.parentMotionId === motion.id);
  return {
    state: motion.state,
    method: motion.method,
    amendment: motion.parentMotionId !== null,
    amendmentOpen: amendments.some((m) => !motionClosed(m.state)),
    quorumMet: board.quorum.met,
    ballots: motion.votedCount,
    viewer: {
      voting: mine.size > 0,
      present: board.you.present,
      mover: motion.movedBy.seatId !== null && mine.has(motion.movedBy.seatId),
      chair: board.you.chair,
      voted: mine.size > 0 && board.you.seats.every((s) => motion.yourSeatsVoted.includes(s.id)),
    },
  };
}

/** Main motions in the order moved, each with its amendments in theirs. */
export function motionThreads(motions: readonly Motion[]) {
  return motions
    .filter((motion) => motion.parentMotionId === null)
    .map((motion) => ({
      motion,
      amendments: motions.filter((m) => m.parentMotionId === motion.id),
    }));
}

/** A seat that acted, as a line reads it: "President (Ana)". */
export function seatLine(by: Motion['movedBy'] | null, fallback: string): string {
  if (!by) return fallback;
  const seat = by.seatName ?? fallback;
  return by.name ? `${seat} (${by.name})` : seat;
}

/**
 * The quorum line's two parts, as message keys: whether there is quorum,
 * then the count of voting seats present. With no voting seat held there
 * is nobody to count, so it says that instead of "0 of 0".
 */
export function quorumLine(quorum: Pick<Board['quorum'], 'met' | 'votingSeats'>): {
  lead: MessageKey;
  detail: MessageKey;
} {
  return {
    lead: quorum.met ? 'motion.quorumMet' : 'motion.quorumNotMet',
    detail: quorum.votingSeats === 0 ? 'motion.quorumNoSeats' : 'motion.quorumCount',
  };
}
