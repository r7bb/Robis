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

/** What the chair does to run the agenda: start it, move on, finish, or clear the times. */
export const AGENDA_STEPS = ['start', 'next', 'finish', 'reset'] as const;
export type AgendaStep = (typeof AGENDA_STEPS)[number];

/**
 * Past this far from the meeting's planned start, the first item is taken
 * to have started a later occurrence (a weekly meeting's next week), and
 * the plan counts from when it started instead.
 */
const PLAN_WINDOW_MS = 12 * 60 * MINUTE_MS;

/** How long an item took, in whole minutes, rounded; null unless it started and ended. */
export function tookMinutes(startedAt: string | null, endedAt: string | null): number | null {
  if (!startedAt || !endedAt) return null;
  return Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / MINUTE_MS);
}

/** An item as `agendaProgress` reads it: its plan and what happened. */
export type ProgressItem = {
  minutes: number | null;
  /** When it was planned to start, as `agendaTimes` gives it. */
  startsAt: string;
  startedAt: string | null;
  endedAt: string | null;
};

/** The item running now, as its clock reads. */
export type RunningProgress = {
  /** Its place in the list, from 0. */
  index: number;
  /** Whole minutes since it started. */
  elapsedMinutes: number;
  /** The planned minutes still to go; below 0 once it runs over; null with none planned. */
  minutesLeft: number | null;
  /** Whether it has run a whole minute past its planned minutes. */
  over: boolean;
};

export type AgendaProgress = {
  /** Waiting before any item starts, running an item, or stopped with none running. */
  phase: 'waiting' | 'running' | 'stopped';
  running: RunningProgress | null;
  /**
   * How far behind the plan the meeting is, in minutes: below 0 when it
   * is ahead. Running, the running item's start against its planned
   * start; stopped, the last item run's end against its planned end;
   * null while waiting.
   */
  behindMinutes: number | null;
};

/** Where the plan counts from: the meeting's start, or the first item's for a later occurrence. */
function planShift(items: readonly ProgressItem[]): number {
  let first: ProgressItem | null = null;
  for (const item of items) {
    if (!item.startedAt) continue;
    if (!first?.startedAt || Date.parse(item.startedAt) < Date.parse(first.startedAt)) first = item;
  }
  if (!first?.startedAt) return 0;
  // The first item run against its own planned start, so a meeting started late reads late.
  const late = Date.parse(first.startedAt) - Date.parse(first.startsAt);
  return Math.abs(late) > PLAN_WINDOW_MS ? late : 0;
}

const wholeMinutes = (ms: number) => Math.round(ms / MINUTE_MS);

/** The item whose end the meeting stopped at: the one that ended last. */
function lastEnded(items: readonly ProgressItem[]): ProgressItem | null {
  let last: ProgressItem | null = null;
  for (const item of items) {
    if (item.endedAt && (!last?.endedAt || Date.parse(item.endedAt) >= Date.parse(last.endedAt))) {
      last = item;
    }
  }
  return last;
}

/**
 * How a meeting is getting on with its agenda at `now`: the item running,
 * how long it has run against its plan, and how far ahead or behind the
 * planned times the meeting is.
 */
export function agendaProgress(items: readonly ProgressItem[], now: Date | string): AgendaProgress {
  const shift = planShift(items);
  const index = items.findIndex((item) => item.startedAt !== null && item.endedAt === null);
  const current = items[index];
  if (current?.startedAt) {
    const started = Date.parse(current.startedAt);
    const elapsedMinutes = Math.max(0, Math.floor((new Date(now).getTime() - started) / MINUTE_MS));
    const minutesLeft = current.minutes === null ? null : current.minutes - elapsedMinutes;
    return {
      phase: 'running',
      running: {
        index,
        elapsedMinutes,
        minutesLeft,
        over: minutesLeft !== null && minutesLeft < 0,
      },
      behindMinutes: wholeMinutes(started - (Date.parse(current.startsAt) + shift)),
    };
  }
  const last = lastEnded(items);
  if (!last?.endedAt) return { phase: 'waiting', running: null, behindMinutes: null };
  const plannedEnd = Date.parse(last.startsAt) + shift + (last.minutes ?? 0) * MINUTE_MS;
  return {
    phase: 'stopped',
    running: null,
    behindMinutes: wholeMinutes(Date.parse(last.endedAt) - plannedEnd),
  };
}
