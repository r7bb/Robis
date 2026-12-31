/**
 * A meeting's agenda: its items in order, each with what it is for, how
 * long it takes, who brings it and the document it rests on. Kept here so
 * the API, the web app and the tests agree on the limits and on when each
 * item starts.
 */

/** What an item is for: a choice to make, a talk to have, or news to hear. */
export const AGENDA_PURPOSES = ['decision', 'discussion', 'information'] as const;
export type AgendaPurpose = (typeof AGENDA_PURPOSES)[number];

/** The most items one meeting's agenda holds. */
export const MEETING_AGENDA_MAX = 30;
export const AGENDA_TITLE_MAX = 200;
export const AGENDA_NOTES_MAX = 1000;
/** The longest one item may be planned to take, in minutes. */
export const AGENDA_ITEM_MINUTES_MAX = 240;

/** Saves of an agenda one person makes in a minute. */
export const MEETING_AGENDA_WRITES_PER_MINUTE = 30;

const MINUTE_MS = 60_000;

/** When each item starts, how long they take together, and whether that runs over. */
export type AgendaTiming = {
  /** Each item's start, in the items' order, as an ISO time. */
  starts: string[];
  totalMinutes: number;
  /** Whether the items together take longer than the meeting. */
  over: boolean;
};

/**
 * Each item's start, from the meeting's: a running sum of the minutes
 * planned before it. An item without minutes starts when the one before
 * it ends and moves the clock on by nothing.
 */
export function agendaTimes(
  startsAt: Date | string,
  items: readonly { minutes: number | null }[],
  meetingMinutes: number,
): AgendaTiming {
  const start = new Date(startsAt).getTime();
  const starts: string[] = [];
  let elapsed = 0;
  for (const item of items) {
    starts.push(new Date(start + elapsed * MINUTE_MS).toISOString());
    elapsed += item.minutes ?? 0;
  }
  return { starts, totalMinutes: elapsed, over: elapsed > meetingMinutes };
}
