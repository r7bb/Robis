import { castByHolders, type MotionSituation, type MotionState, motionClosed } from '@robis/shared';
import type { MessageKey } from '../../../lib/i18n/messages/en.ts';
import type { Board, Motion } from './use-motions.ts';

/**
 * The Motions section's plain logic (O4), kept apart from React: where the
 * viewer stands on a motion, for the helper beside it, whether they may
 * declare an interest on it, how the list is ordered (each motion, then
 * its amendments), and where they stand with proxies.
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

/** The viewer's seats that declared an interest on a motion. */
function yourDeclaredSeats(motion: Motion, board: Board): Set<string> {
  const declared = new Set(motion.interests.map((one) => one.seatId));
  return new Set(board.you.seats.filter((seat) => declared.has(seat.id)).map((seat) => seat.id));
}

/**
 * Whether the viewer may declare an interest on a motion: it is open, and
 * one of their voting seats has neither voted on it nor declared.
 */
export function mayDeclareInterest(motion: Motion, board: Board): boolean {
  if (motionClosed(motion.state)) return false;
  const declared = yourDeclaredSeats(motion, board);
  return board.you.seats.some(
    (seat) => !declared.has(seat.id) && !motion.yourSeatsVoted.includes(seat.id),
  );
}

/** Where the viewer stands on one motion of the board. */
export function situationOf(motion: Motion, board: Board): MotionSituation {
  const mine = new Set(board.you.seats.map((seat) => seat.id));
  const declared = yourDeclaredSeats(motion, board);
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
      declared: mine.size > 0 && declared.size === mine.size,
    },
  };
}

/** Whether the vote of one of the viewer's own seats is in on a motion (not one they hold by proxy). */
export function ownVoteIn(motion: Motion, board: Board): boolean {
  return board.you.seats.some((seat) => motion.yourSeatsVoted.includes(seat.id));
}

export type ProxySeat = Board['proxies']['voteFor'][number];

/**
 * Where a seat whose proxy the viewer holds stands on one motion: null
 * while it takes no votes cast in Robis (not open, or by voice or hands);
 * otherwise turned off, declared, voted, its holder present (who votes
 * themselves), the viewer not yet marked present, or ready to vote.
 */
export type ProxyVoteState = 'off' | 'declared' | 'voted' | 'holderHere' | 'notPresent' | 'vote';

export function proxyVoteState(
  motion: Motion,
  board: Board,
  seat: ProxySeat,
): ProxyVoteState | null {
  if (motion.state !== 'voting' || !castByHolders(motion.method)) return null;
  if (!board.proxies.allowed) return 'off';
  if (motion.interests.some((one) => one.seatId === seat.seatId)) return 'declared';
  if (motion.yourSeatsVoted.includes(seat.seatId)) return 'voted';
  if (!seat.inUse) return 'holderHere';
  if (!board.you.present) return 'notPresent';
  return 'vote';
}

/** The viewer's seats they may appoint a proxy for now: proxies open, and none named yet. */
export function seatsToAppointFor(board: Board): Board['proxies']['appointable'] {
  if (!board.proxies.open) return [];
  const named = new Set(board.proxies.seats.map((one) => one.seatId));
  return board.proxies.appointable.filter((seat) => !named.has(seat.id));
}

/** The line every reader sees for a seat with a proxy: in use, or its holder present. */
export function proxyLineKey(one: Board['proxies']['seats'][number]): MessageKey {
  return one.inUse ? 'motion.proxy.line' : 'motion.proxy.lineHolderHere';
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
