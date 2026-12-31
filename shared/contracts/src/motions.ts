import { CHECKIN_MIN_RATERS } from './checkins.ts';
import type { Locale } from './locales.ts';

/**
 * Motions and votes (organization mode, O4), without a database or React:
 * the states a motion moves through, the four ways a meeting votes,
 * quorum, the majority rule, when a result may show its numbers, and the
 * plain words of the "What can I do now?" helper.
 *
 * The rules, kept simple on purpose and written down here:
 * - A holder of a voting seat moves a motion; a holder of another voting
 *   seat seconds it. The meeting's chair (its organiser, or an admin)
 *   opens debate, calls the vote and closes it.
 * - An amendment is a motion on a motion in debate. Adopted, its words
 *   replace the motion's; the first words are kept as `originalText`.
 *   A motion is not put to a vote while an amendment on it is open.
 * - Quorum is counted in voting seats: a seat is present when the person
 *   holding it today is marked present at the meeting. The rule is a
 *   number of seats, a share of them, or (unless set) a majority of the
 *   voting seats held today.
 * - A motion is adopted when more votes are cast for it than against
 *   (yes > no). Abstentions are recorded and do not count either way; a
 *   tie fails.
 * - Fewer than three votes in all and a result shows no numbers, only
 *   adopted or failed (`showsBreakdown`), the rule check ins already use.
 *   A roll call is the exception: naming each seat's vote is what a roll
 *   call is for. A secret ballot goes further and is not closed at all
 *   with fewer than three ballots (`secretBallotTooFew`): even "adopted"
 *   would tell one voter how the other chose. The chair voids it instead.
 * - Only people marked present vote, and a vote counted from the votes
 *   cast closes only while quorum still holds. A voice vote or a show of
 *   hands is the chair's count, at most one vote per voting seat present,
 *   and the record says the chair counted it.
 * - A holder of a voting seat may declare an interest (a conflict of
 *   interest) on an open motion it has not voted on, with a short note if
 *   wanted. It is kept for good and shown to everyone who reads the
 *   meeting, and the seat does not vote on that motion. A chair's count
 *   leaves out the seats present that declared; quorum still counts them.
 */

export const MOTION_STATES = [
  'moved',
  'seconded',
  'debating',
  'voting',
  'adopted',
  'failed',
  'withdrawn',
] as const;
export type MotionState = (typeof MOTION_STATES)[number];

/** Settled: nothing more happens to it. */
export const MOTION_CLOSED_STATES = ['adopted', 'failed', 'withdrawn'] as const;

export function motionClosed(state: MotionState): boolean {
  return (MOTION_CLOSED_STATES as readonly MotionState[]).includes(state);
}

/**
 * How a meeting votes: by voice, or a show of hands, the chair recording
 * the totals; by roll call, each seat's vote recorded; or by secret
 * ballot, only the totals recorded and never who chose what.
 */
export const MOTION_METHODS = ['voice', 'hands', 'roll_call', 'secret'] as const;
export type MotionMethod = (typeof MOTION_METHODS)[number];

/** The methods where each holder casts their own vote in Robis. */
export const MOTION_CAST_METHODS = ['roll_call', 'secret'] as const satisfies MotionMethod[];

export function castByHolders(method: MotionMethod | null): boolean {
  return method === 'roll_call' || method === 'secret';
}

export const MOTION_VOTES = ['yes', 'no', 'abstain'] as const;
export type MotionVote = (typeof MOTION_VOTES)[number];

/** The longest a motion's words may be: a decision's statement holds them whole. */
export const MOTION_TEXT_MAX = 2000;
/** Motions one meeting holds at most, amendments included. */
export const MOTIONS_PER_MEETING = 200;
/** Motion steps one person takes in a minute: a lively meeting, not a script. */
export const MOTION_WRITES_PER_MINUTE = 60;
/** The most votes of one kind a chair records by voice or hands. */
export const MOTION_TOTAL_MAX = 1000;
/** The longest note a seat gives when it declares an interest on a motion. */
export const MOTION_INTEREST_NOTE_MAX = 280;

/**
 * Fewer votes than this in all and a result shows no numbers: with one or
 * two, the numbers would say who chose what. The same floor as check ins.
 */
export const MOTION_MIN_VOTES_SHOWN = CHECKIN_MIN_RATERS;

export type MotionTotals = { yes: number; no: number; abstain: number };

/** Simple majority of the votes cast: more for than against; abstentions do not count. */
export function motionAdopted(totals: MotionTotals): boolean {
  return totals.yes > totals.no;
}

export function votesCast(totals: MotionTotals): number {
  return totals.yes + totals.no + totals.abstain;
}

/** Whether a result may show its numbers: always for a roll call, else from three votes. */
export function showsBreakdown(method: MotionMethod, totals: MotionTotals): boolean {
  return method === 'roll_call' || votesCast(totals) >= MOTION_MIN_VOTES_SHOWN;
}

/**
 * A secret ballot with fewer ballots than this is not closed, only voided:
 * with one or two, adopted or failed alone says how someone voted.
 */
export function secretBallotTooFew(method: MotionMethod | null, ballots: number): boolean {
  return method === 'secret' && ballots < MOTION_MIN_VOTES_SHOWN;
}

/** Whether the chair counted the votes (a voice vote or a show of hands). */
export function countedByChair(method: MotionMethod | null): boolean {
  return method === 'voice' || method === 'hands';
}

/** A workspace's quorum: a majority of voting seats unless set to a number or a share. */
export const QUORUM_KINDS = ['majority', 'count', 'share'] as const;
export type QuorumKind = (typeof QUORUM_KINDS)[number];
export type QuorumRule =
  | { kind: 'majority' }
  | { kind: 'count'; value: number }
  | { kind: 'share'; value: number };

export const QUORUM_DEFAULT: QuorumRule = { kind: 'majority' };
/** A number of seats is at most the seats a workspace keeps (`SEATS_PER_WORKSPACE`). */
export const QUORUM_COUNT_MAX = 200;

/**
 * Voting seats that must be present for a vote, of `votingSeats` held
 * today: a majority is more than half; a share rounds up; never fewer
 * than one, so a body with no voting seats can never vote.
 */
export function quorumNeeded(rule: QuorumRule, votingSeats: number): number {
  switch (rule.kind) {
    case 'majority':
      return Math.floor(votingSeats / 2) + 1;
    case 'count':
      return Math.max(1, rule.value);
    case 'share':
      return Math.max(1, Math.ceil((votingSeats * rule.value) / 100));
  }
}

export type Quorum = { votingSeats: number; present: number; needed: number; met: boolean };

export function quorumOf(rule: QuorumRule, votingSeats: number, present: number): Quorum {
  const needed = quorumNeeded(rule, votingSeats);
  return { votingSeats, present, needed, met: present >= needed };
}

/** Where the viewer stands on one motion, for the helper beside it. */
export type MotionSituation = {
  state: MotionState;
  method: MotionMethod | null;
  /** An amendment, not a main motion. */
  amendment: boolean;
  /** An amendment on it is still open. */
  amendmentOpen: boolean;
  quorumMet: boolean;
  /** While a roll call or secret ballot is open, how many seats have voted. */
  ballots: number | null;
  viewer: {
    /** Holds a voting seat today. */
    voting: boolean;
    /** Marked present at the meeting by the chair. */
    present: boolean;
    /** Holds the seat that moved it. */
    mover: boolean;
    chair: boolean;
    /** Has voted with every voting seat they hold, where holders cast their own. */
    voted: boolean;
    /** Has declared an interest on it with every voting seat they hold, so does not vote. */
    declared: boolean;
  };
};

/** One line of advice, by its message key (`motion.advice.<key>` in the message files). */
export type MotionAdvice =
  | 'second'
  | 'awaitSecond'
  | 'openDebate'
  | 'speak'
  | 'amend'
  | 'callQuestion'
  | 'callVote'
  | 'needQuorum'
  | 'settleAmendment'
  | 'vote'
  | 'voted'
  | 'declared'
  | 'notPresent'
  | 'counted'
  | 'closeVote'
  | 'voidVote'
  | 'withdraw'
  | 'follow'
  | 'adopted'
  | 'failed'
  | 'withdrawn';

/**
 * What the viewer can do now, in the order to read it. Guidance in plain
 * words for someone new to meeting rules, not a ruling: the chair decides.
 */
export function motionAdvice(s: MotionSituation): MotionAdvice[] {
  if (s.state === 'adopted' || s.state === 'failed' || s.state === 'withdrawn') return [s.state];
  const { viewer } = s;
  const tail: MotionAdvice[] = [];
  if ((viewer.mover || viewer.chair) && s.state !== 'voting') tail.push('withdraw');
  if (!viewer.voting && !viewer.chair) tail.push('follow');
  return [...ADVICE_BY_STATE[s.state](s), ...tail];
}

type OpenState = 'moved' | 'seconded' | 'debating' | 'voting';

const ADVICE_BY_STATE: Record<OpenState, (s: MotionSituation) => MotionAdvice[]> = {
  moved: ({ viewer }) => {
    if (viewer.mover) return ['awaitSecond'];
    return viewer.voting ? ['second'] : [];
  },
  seconded: ({ viewer }) => [viewer.chair ? 'openDebate' : 'speak'],
  debating: (s) => {
    const amend: MotionAdvice[] = s.viewer.voting && !s.amendment ? ['amend'] : [];
    const next = nextInDebate(s);
    return ['speak', ...amend, ...(next ? [next] : [])];
  },
  voting: ({ method, ballots, viewer }) => {
    const own: MotionAdvice[] = [];
    if (!castByHolders(method)) own.push('counted');
    else if (viewer.voting) own.push(ownVote(viewer));
    if (viewer.chair) own.push(secretBallotTooFew(method, ballots ?? 0) ? 'voidVote' : 'closeVote');
    return own;
  },
};

function ownVote(viewer: MotionSituation['viewer']): MotionAdvice {
  if (viewer.declared) return 'declared';
  if (viewer.voted) return 'voted';
  return viewer.present ? 'vote' : 'notPresent';
}

/** What comes after debate, for the viewer: the amendment first, then quorum, then the vote. */
function nextInDebate(s: MotionSituation): MotionAdvice | null {
  if (s.amendmentOpen) return 'settleAmendment';
  if (!s.viewer.chair && !s.viewer.voting) return null;
  if (!s.quorumMet) return 'needQuorum';
  return s.viewer.chair ? 'callVote' : 'callQuestion';
}

const METHOD_WORDS: Record<Locale, Record<MotionMethod, string>> = {
  en: {
    voice: 'voice vote',
    hands: 'show of hands',
    roll_call: 'roll call',
    secret: 'secret ballot',
  },
  es: {
    voice: 'votación a viva voz',
    hands: 'votación a mano alzada',
    roll_call: 'votación nominal',
    secret: 'votación secreta',
  },
};

/** A method in words, in a language. */
export function motionMethodWords(method: MotionMethod, locale: Locale): string {
  return METHOD_WORDS[locale][method];
}

/**
 * The line a decision made from an adopted motion carries as its reasons:
 * how it was voted on, where, and the numbers when they may be shown.
 * Part of the decision's signed words.
 */
export function motionResultLine(
  result: { method: MotionMethod; totals: MotionTotals; meetingTitle: string },
  locale: Locale,
): string {
  const how = motionMethodWords(result.method, locale);
  const { yes, no, abstain } = result.totals;
  const shown = showsBreakdown(result.method, result.totals);
  const counted = countedByChair(result.method);
  if (locale === 'es') {
    const head = `Moción aprobada por ${how} en ${result.meetingTitle}${counted ? ', según el recuento de la presidencia' : ''}`;
    return shown
      ? `${head}: ${yes} a favor, ${no} en contra, ${abstain} abstenciones.`
      : `${head}. Muy pocos votos para mostrar el desglose.`;
  }
  const head = `Motion adopted by ${how} at ${result.meetingTitle}${counted ? ', as counted by the chair' : ''}`;
  return shown
    ? `${head}: ${yes} yes, ${no} no, ${abstain} abstaining.`
    : `${head}. Too few votes to show a breakdown.`;
}

/** A decision's title from a motion's words: the first line, cut to fit with an ellipsis. */
export function motionDecisionTitle(text: string, max: number): string {
  const line = text.split('\n')[0]!.trim();
  return line.length <= max ? line : `${line.slice(0, max - 1).trimEnd()}…`;
}
