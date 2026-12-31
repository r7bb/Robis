import { wallOf } from './calendar.ts';

/**
 * Quorum at risk, before a meeting (organization mode), without a
 * database or React. A heads-up from the answers given so far, never a
 * promise: people change their minds, and quorum is counted at the
 * meeting from who is marked present.
 *
 * The rules, written down here:
 * - The seats are the voting seats held on the meeting's day, counted
 *   per seat as quorum at the meeting counts them: one person holding
 *   two seats who says yes is two seats said yes.
 * - A holder who said yes is expected. Maybe, no answer and not asked to
 *   the meeting are unanswered or uncertain; no is not coming.
 * - A seat nobody holds that day is vacant: it is not among the seats and
 *   is never a yes, as quorum at the meeting leaves it out too.
 * - Quorum is at risk when fewer seats said yes than quorum needs. With
 *   no voting seats held there is nothing to be at risk.
 * - Owners, admins and the organiser hear of it on Your day the day
 *   before the meeting and on its day, on the meeting's own clock.
 */

/** What a holder said to the meeting; null for no answer yet, or not asked. */
export type QuorumAnswer = 'yes' | 'maybe' | 'no' | null;

/** A voting seat on the meeting's day, and who holds it; null for vacant. */
export type OutlookSeat = { seatId: string; userId: string | null };

export type QuorumOutlook = {
  /** Voting seats held on the meeting's day. */
  seats: number;
  yes: number;
  no: number;
  maybe: number;
  /** Held seats whose holder has not answered, or was not asked. */
  unanswered: number;
  /** Voting seats nobody holds that day; not among `seats`. */
  vacant: number;
  /** Seats quorum needs, by the workspace's rule. */
  needed: number;
  atRisk: boolean;
};

/** An invitee's stored response as an answer: pending is no answer yet. */
export function answerOf(response: 'pending' | 'yes' | 'no' | 'maybe'): QuorumAnswer {
  return response === 'pending' ? null : response;
}

/** How each seat's holder answered, counted per seat. */
export function quorumOutlook({
  votingSeats,
  answers,
  needed,
}: {
  votingSeats: readonly OutlookSeat[];
  answers: ReadonlyMap<string, QuorumAnswer>;
  needed: number;
}): QuorumOutlook {
  const held = votingSeats.filter((seat) => seat.userId !== null);
  const said = held.map((seat) => answers.get(seat.userId!) ?? null);
  const count = (answer: QuorumAnswer) => said.filter((one) => one === answer).length;
  const yes = count('yes');
  return {
    seats: held.length,
    yes,
    no: count('no'),
    maybe: count('maybe'),
    unanswered: count(null),
    vacant: votingSeats.length - held.length,
    needed,
    atRisk: held.length > 0 && yes < needed,
  };
}

/** The wall-clock calendar day in `zone` at `instant`, as midnight UTC of that day. */
function dayIn(instant: Date, zone: string): number {
  const wall = wallOf(instant, zone);
  return Date.UTC(wall.year, wall.month - 1, wall.day);
}

const DAY_MS = 86_400_000;

/**
 * Whether a meeting starting at `startsAt` is still to start and falls
 * today or tomorrow on the meeting's own clock: when Your day says its
 * quorum is at risk.
 */
export function quorumRiskDue(startsAt: Date, now: Date, timeZone: string): boolean {
  if (startsAt.getTime() <= now.getTime()) return false;
  const daysAhead = (dayIn(startsAt, timeZone) - dayIn(now, timeZone)) / DAY_MS;
  return daysAhead === 0 || daysAhead === 1;
}

/** How near a meeting's start the card says its quorum is at risk: answers come late, so not before. */
export const QUORUM_RISK_CARD_DAYS = 7;

/** Whether a meeting's card says its quorum is at risk: only within a week of its start. */
export function quorumRiskOnCard(startsAt: Date, now: Date): boolean {
  const ahead = startsAt.getTime() - now.getTime();
  return ahead > 0 && ahead <= QUORUM_RISK_CARD_DAYS * DAY_MS;
}

/** The most meetings Your day lists with quorum at risk. */
export const MY_QUORUM_RISKS_SHOWN = 10;
