import { OBSERVER_MIN_AGREED } from './course.ts';

/**
 * A team's health as its course's instructors see it, and the team sees it
 * too: four plain signals about the team as a whole, each a state and a
 * date, never a name or a count. Worked out here from facts the server
 * reads in one query per signal across a course's teams.
 */

/** Days without a card moving before the board reads as quiet. */
export const BOARD_QUIET_DAYS = 7;
/** Days without a decision made or proposed before decisions read as quiet. */
export const DECISIONS_QUIET_DAYS = 14;

export const CHECKIN_SIGNALS = ['answered', 'missed', 'too_few', 'no_round'] as const;
export const CHARTER_SIGNALS = ['agreed', 'not_agreed', 'none'] as const;
export const BOARD_SIGNALS = ['moving', 'quiet'] as const;
export const DECISION_SIGNALS = ['recent', 'quiet'] as const;

type Signal<S> = { state: S; on: Date | null };

export type TeamHealth = {
  /** The last check in round that is over: did at least half of those who said yes answer? */
  checkin: Signal<(typeof CHECKIN_SIGNALS)[number]>;
  /** Has everyone asked agreed to the charter's words as last asked? */
  charter: Signal<(typeof CHARTER_SIGNALS)[number]>;
  /** Has a card moved on a board everyone in the team can read, lately? */
  board: Signal<(typeof BOARD_SIGNALS)[number]>;
  /** Has a decision been proposed or made, lately? */
  decisions: Signal<(typeof DECISION_SIGNALS)[number]>;
};

/** What the server reads for one team, before it is made into signals. */
export type TeamHealthFacts = {
  /** The last round that is over, with who said yes and how many of them answered it. */
  round: { closesAt: Date; agreed: number; answered: number } | null;
  /** The charter, with how many are asked and how many agreed to its words as last asked. */
  charter: { askedAt: Date; asked: number; agreed: number; lastAgreedAt: Date | null } | null;
  lastMove: Date | null;
  lastDecision: Date | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

const within = (at: Date | null, days: number, now: Date) =>
  at !== null && now.getTime() - at.getTime() < days * DAY_MS;

/**
 * The check in signal keeps the observer's floor: with fewer than
 * `OBSERVER_MIN_AGREED` people who said yes, whether half answered could
 * point at who did not, so it reads as too few to show.
 */
function checkinSignal(round: TeamHealthFacts['round']): TeamHealth['checkin'] {
  if (!round) return { state: 'no_round', on: null };
  if (round.agreed < OBSERVER_MIN_AGREED) return { state: 'too_few', on: round.closesAt };
  const answered = Math.min(round.answered, round.agreed);
  return { state: answered * 2 < round.agreed ? 'missed' : 'answered', on: round.closesAt };
}

function charterSignal(charter: TeamHealthFacts['charter']): TeamHealth['charter'] {
  if (!charter) return { state: 'none', on: null };
  if (charter.asked > 0 && charter.agreed >= charter.asked) {
    return { state: 'agreed', on: charter.lastAgreedAt ?? charter.askedAt };
  }
  return { state: 'not_agreed', on: charter.askedAt };
}

export function teamHealthOf(facts: TeamHealthFacts, now: Date): TeamHealth {
  return {
    checkin: checkinSignal(facts.round),
    charter: charterSignal(facts.charter),
    board: {
      state: within(facts.lastMove, BOARD_QUIET_DAYS, now) ? 'moving' : 'quiet',
      on: facts.lastMove,
    },
    decisions: {
      state: within(facts.lastDecision, DECISIONS_QUIET_DAYS, now) ? 'recent' : 'quiet',
      on: facts.lastDecision,
    },
  };
}

const FLAGGED: ReadonlySet<string> = new Set(['missed', 'not_agreed', 'none', 'quiet']);

/** Whether a signal is one an instructor may want to look into. */
export function isFlagged(state: string): boolean {
  return FLAGGED.has(state);
}
