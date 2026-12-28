import { OBSERVER_MIN_AGREED } from './course.ts';

/**
 * A team's health as its course's instructors see it, and the team sees it
 * too: four plain signals about the team as a whole, each a state and a
 * day, never a name or a count. Worked out here from facts the server
 * reads in one query per signal across a course's teams.
 */

/** Days without a card moving before the board reads as quiet. */
export const BOARD_QUIET_DAYS = 7;
/** Days without a decision made or proposed before decisions read as quiet. */
export const DECISIONS_QUIET_DAYS = 14;

export const CHECKIN_SIGNALS = ['answered', 'missed', 'too_few', 'no_round'] as const;
export const CHARTER_SIGNALS = ['agreed', 'not_agreed', 'none', 'too_few'] as const;
export const BOARD_SIGNALS = ['moving', 'quiet', 'too_few'] as const;
export const DECISION_SIGNALS = ['recent', 'quiet', 'too_few'] as const;

/** A state and the day (UTC, `YYYY-MM-DD`) it is about: never a time, which says more. */
type Signal<S> = { state: S; on: string | null };

export type TeamHealth = {
  /** The last check in round that is over: did at least half of those who said yes answer? */
  checkin: Signal<(typeof CHECKIN_SIGNALS)[number]>;
  /** Has everyone who said yes agreed to the charter's words as last asked? */
  charter: Signal<(typeof CHARTER_SIGNALS)[number]>;
  /** Has someone who said yes moved a card, on a board the whole team reads, lately? */
  board: Signal<(typeof BOARD_SIGNALS)[number]>;
  /** Has someone who said yes proposed or made a decision, lately? */
  decisions: Signal<(typeof DECISION_SIGNALS)[number]>;
};

/**
 * What the server reads for one team, before it is made into signals.
 * Everything is counted among the people who said yes to course mode, and
 * nobody else: what someone who said no did is never read into a signal.
 */
export type TeamHealthFacts = {
  /** People in the team who said yes to course mode, as the words read now. */
  agreed: number;
  /** The last round that is over, and how many who said yes answered it. */
  round: { closesAt: Date; answered: number } | null;
  /** The charter: how many who said yes are asked, and how many agreed to its words as last asked. */
  charter: { askedAt: Date; asked: number; agreed: number; lastAgreedAt: Date | null } | null;
  lastMove: Date | null;
  lastDecision: Date | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** The UTC day of a moment. */
const dayOf = (at: Date | null) => (at ? at.toISOString().slice(0, 10) : null);

const within = (at: Date | null, days: number, now: Date) =>
  at !== null && now.getTime() - at.getTime() < days * DAY_MS;

function checkinSignal(round: TeamHealthFacts['round'], agreed: number): TeamHealth['checkin'] {
  if (!round) return { state: 'no_round', on: null };
  const answered = Math.min(round.answered, agreed);
  return { state: answered * 2 < agreed ? 'missed' : 'answered', on: dayOf(round.closesAt) };
}

function charterSignal(charter: TeamHealthFacts['charter']): TeamHealth['charter'] {
  if (!charter) return { state: 'none', on: null };
  if (charter.asked > 0 && charter.agreed >= charter.asked) {
    return { state: 'agreed', on: dayOf(charter.lastAgreedAt ?? charter.askedAt) };
  }
  return { state: 'not_agreed', on: dayOf(charter.askedAt) };
}

const TOO_FEW = { state: 'too_few', on: null } as const;

/**
 * The four signals. They keep the observer's floor: with fewer than
 * `OBSERVER_MIN_AGREED` people who said yes, any of them could point at
 * one person, so each reads as too few to show.
 */
export function teamHealthOf(facts: TeamHealthFacts, now: Date): TeamHealth {
  if (facts.agreed < OBSERVER_MIN_AGREED) {
    return { checkin: TOO_FEW, charter: TOO_FEW, board: TOO_FEW, decisions: TOO_FEW };
  }
  return {
    checkin: checkinSignal(facts.round, facts.agreed),
    charter: charterSignal(facts.charter),
    board: {
      state: within(facts.lastMove, BOARD_QUIET_DAYS, now) ? 'moving' : 'quiet',
      on: dayOf(facts.lastMove),
    },
    decisions: {
      state: within(facts.lastDecision, DECISIONS_QUIET_DAYS, now) ? 'recent' : 'quiet',
      on: dayOf(facts.lastDecision),
    },
  };
}

const FLAGGED: ReadonlySet<string> = new Set(['missed', 'not_agreed', 'none', 'quiet']);

/** Whether a signal is one an instructor may want to look into. */
export function isFlagged(state: string): boolean {
  return FLAGGED.has(state);
}
