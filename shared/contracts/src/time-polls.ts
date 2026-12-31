/**
 * "Find a time" polls: someone offers a few candidate times for a meeting,
 * the people asked say which suit them, and one becomes the meeting. Kept
 * here so the API, the web app and the tests agree on the limits and on
 * which time reads as the best.
 */

/** What someone says of one candidate time: it suits, it would do if need be, or it does not. */
export const TIME_POLL_ANSWERS = ['yes', 'maybe', 'no'] as const;
export type TimePollAnswer = (typeof TIME_POLL_ANSWERS)[number];

/** The fewest candidate times a poll offers: one would be no choice. */
export const TIME_POLL_OPTIONS_MIN = 2;
/** The most candidate times a poll offers. */
export const TIME_POLL_OPTIONS_MAX = 12;
/** The most people one poll asks, its maker aside. */
export const TIME_POLL_PEOPLE_MAX = 50;
export const TIME_POLL_TITLE_MAX = 200;
export const TIME_POLL_NOTE_MAX = 1000;

/** New polls and changes to them, answers included, one person makes in a minute. */
export const TIME_POLL_WRITES_PER_MINUTE = 60;

/** How long a closed poll stays in the list, so people see what came of it. */
export const TIME_POLL_CLOSED_KEPT_DAYS = 14;

/** A candidate time's tallies, as the list gives them. */
export type TimePollTally = {
  id: string;
  startsAt: string;
  yes: number;
  maybe: number;
  no: number;
};

/**
 * The candidate times, best first: the most yes, then the most "if need
 * be", then the fewest no, then the earliest. A copy; the given list is
 * left as it was.
 */
export function rankTimePollOptions<T extends TimePollTally>(options: readonly T[]): T[] {
  return [...options].sort(
    (a, b) =>
      b.yes - a.yes ||
      b.maybe - a.maybe ||
      a.no - b.no ||
      Date.parse(a.startsAt) - Date.parse(b.startsAt),
  );
}

/**
 * The time to highlight as the best, or null while nobody has said yes or
 * "if need be" to any: a poll with no answers has no best time yet.
 */
export function bestTimePollOption(options: readonly TimePollTally[]): string | null {
  const [best] = rankTimePollOptions(options);
  if (!best || best.yes + best.maybe === 0) return null;
  return best.id;
}
