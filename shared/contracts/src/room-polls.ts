/**
 * Polls in chat rooms: a question with two to ten answers, posted as a
 * message, that everyone in the room can vote in until it closes. No React
 * and no database, so the API and the app share one reading of each rule:
 * which answers a poll may have, when it is closed, which picks a vote may
 * hold, and how the votes are counted.
 */

/** Answers a poll may have: enough to choose between, few enough to read. */
export const ROOM_POLL_OPTIONS_MIN = 2;
export const ROOM_POLL_OPTIONS_MAX = 10;
/** An answer is short enough for a button. */
export const ROOM_POLL_OPTION_MAX_LENGTH = 100;
/** The question is a message, but a short one. */
export const ROOM_POLL_QUESTION_MAX_LENGTH = 300;
/** The furthest ahead a closing time may be. */
export const ROOM_POLL_OPEN_MAX_DAYS = 30;
/** A closing time must be at least this far ahead when it is set. */
const CLOSES_SOONEST_MS = 60_000;
/** Who chose an answer, by id, sent with it: enough for a few faces and a name or two. */
export const ROOM_POLL_VOTERS_SHOWN = 12;

const DAY_MS = 86_400_000;

/**
 * One answer as it is compared with the others: letters that look alike made
 * one form (full-width, composed accents), runs of spaces made one, case set aside.
 */
const sameness = (label: string) =>
  label.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * What is wrong with a poll's answers as written, or null when nothing is:
 * two to ten of them, none blank, none too long, none twice (however written).
 */
export function roomPollOptionsProblem(options: readonly string[]): string | null {
  if (options.length < ROOM_POLL_OPTIONS_MIN) {
    return `A poll needs at least ${ROOM_POLL_OPTIONS_MIN} answers`;
  }
  if (options.length > ROOM_POLL_OPTIONS_MAX) {
    return `A poll can have at most ${ROOM_POLL_OPTIONS_MAX} answers`;
  }
  const trimmed = options.map((option) => option.trim());
  if (trimmed.some((option) => option.length === 0)) return 'An answer cannot be blank';
  if (trimmed.some((option) => option.length > ROOM_POLL_OPTION_MAX_LENGTH)) {
    return `Keep each answer to ${ROOM_POLL_OPTION_MAX_LENGTH} characters`;
  }
  if (new Set(trimmed.map(sameness)).size !== trimmed.length) return 'Give each answer once';
  return null;
}

/** What is wrong with a closing time chosen at `now`, or null when nothing is. */
export function roomPollClosesProblem(closesAt: Date, now: Date): string | null {
  const ahead = closesAt.getTime() - now.getTime();
  if (ahead < CLOSES_SOONEST_MS) return 'Pick a closing time at least a minute from now';
  if (ahead > ROOM_POLL_OPEN_MAX_DAYS * DAY_MS) {
    return `A poll can stay open for ${ROOM_POLL_OPEN_MAX_DAYS} days at most`;
  }
  return null;
}

type When = Date | string | null;

const timeOf = (at: Date | string) => new Date(at).getTime();

/** Closed once its creator closed it, or its closing time has come. */
export function isRoomPollClosed(poll: { closedAt: When; closesAt: When }, now: Date): boolean {
  if (poll.closedAt !== null) return true;
  return poll.closesAt !== null && timeOf(poll.closesAt) <= now.getTime();
}

/**
 * What is wrong with one person's picks, or null when nothing is. None
 * takes their vote back; more than one only where the poll allows it; each
 * one of this poll's own answers, and once.
 */
export function roomPollPicksProblem(
  picks: readonly string[],
  optionIds: readonly string[],
  multiple: boolean,
): string | null {
  if (new Set(picks).size !== picks.length) return 'Pick each answer once';
  const known = new Set(optionIds);
  if (picks.some((pick) => !known.has(pick))) return 'That is not an answer in this poll';
  if (!multiple && picks.length > 1) return 'This poll takes one answer';
  return null;
}

/**
 * The picks after a tap on one answer. With one answer allowed, it becomes
 * the pick (or, tapped again, is taken back); with more, it alone is added
 * or taken away. A new list; the one given is left as it was.
 */
export function togglePick(
  current: readonly string[],
  optionId: string,
  multiple: boolean,
): string[] {
  const picked = current.includes(optionId);
  if (!multiple) return picked ? [] : [optionId];
  return picked ? current.filter((id) => id !== optionId) : [...current, optionId];
}

/** An answer and who chose it, as counted. */
export type TallyOption = { id: string; voterIds: readonly string[] };

/**
 * How many people voted, and each answer's votes and share. A share is of
 * the people who voted, so where more than one answer may be picked the
 * shares can add up to more than the whole.
 */
export function tallyRoomPoll(options: readonly TallyOption[]): {
  voters: number;
  options: { id: string; votes: number; share: number }[];
} {
  const voters = new Set(options.flatMap((option) => option.voterIds)).size;
  return {
    voters,
    options: options.map((option) => ({
      id: option.id,
      votes: option.voterIds.length,
      share: voters === 0 ? 0 : option.voterIds.length / voters,
    })),
  };
}

/** A share as a whole percentage. */
export function sharePercent(share: number): number {
  return Math.round(share * 100);
}

/** How many people voted, as a line under the poll, and whether it is closed. */
export function roomPollCountLine(voters: number, closed: boolean): string {
  if (voters === 0) return closed ? 'Closed. No votes' : 'No votes yet';
  const people = voters === 1 ? '1 person voted' : `${voters} people voted`;
  return closed ? `Closed. ${people}` : people;
}
