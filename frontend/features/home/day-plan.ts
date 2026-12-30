/**
 * Plan my day: the rest of today laid out from now (or, in the small hours,
 * from the start of the working day) to its end. Meetings keep their times; the gaps between them become focus blocks,
 * one per assigned issue, in the order given (the home already lists the
 * issues due first). Pure, so it is tested without a page.
 */

const MINUTE = 60_000;
const QUARTER_MINUTES = 15;
/** A focus block: long enough to get somewhere, short enough to stand up after. */
const FOCUS_MINUTES = 50;
const BREAK_MINUTES = 10;
/** A gap shorter than this is left alone: too short to settle into work. */
const SHORTEST_FOCUS_MINUTES = 25;
const DEFAULT_START_HOUR = 9;
const DEFAULT_END_HOUR = 18;

/** Today on `now`'s local clock, at `hour` o'clock. */
export function todayAt(now: Date, hour: number): Date {
  const time = new Date(now);
  time.setHours(hour, 0, 0, 0);
  return time;
}

export type PlanMeeting = {
  id: string;
  title: string;
  startsAt: Date;
  minutes: number;
  /**
   * Set for a sign-up shift kept in the plan like a meeting: where it
   * opens, and its workspace. A meeting has neither.
   */
  shift?: { href: string; workspaceName: string };
};
export type PlanIssue = { id: string; title: string; key: string; workspaceId: string };

export type DaySlot<I extends PlanIssue = PlanIssue> =
  | { kind: 'meeting'; start: Date; end: Date; meeting: PlanMeeting }
  | { kind: 'focus'; start: Date; end: Date; issue: I };

/** The next quarter hour on the local clock, or the time itself when it is on one. */
function upToQuarter(time: Date): Date {
  const next = new Date(time);
  const exact = next.getSeconds() === 0 && next.getMilliseconds() === 0;
  next.setSeconds(0, 0);
  const past = next.getMinutes() % QUARTER_MINUTES;
  if (past > 0 || !exact) next.setMinutes(next.getMinutes() + (QUARTER_MINUTES - past));
  return next;
}

const later = (time: Date, minutes: number) => new Date(time.getTime() + minutes * MINUTE);
const earliest = (a: Date, b: Date) => (a < b ? a : b);
const latest = (a: Date, b: Date) => (a > b ? a : b);

/** Focus blocks for the issues still waiting, from `from` until `until`. */
function fillGap<I extends PlanIssue>(from: Date, until: Date, waiting: I[]): DaySlot<I>[] {
  const blocks: DaySlot<I>[] = [];
  let at = from;
  while (waiting.length > 0 && until.getTime() - at.getTime() >= SHORTEST_FOCUS_MINUTES * MINUTE) {
    const issue = waiting.shift() as I;
    const end = earliest(later(at, FOCUS_MINUTES), until);
    blocks.push({ kind: 'focus', start: at, end, issue });
    at = upToQuarter(later(end, BREAK_MINUTES));
  }
  return blocks;
}

export function planDay<I extends PlanIssue>(
  now: Date,
  meetings: readonly PlanMeeting[],
  issues: readonly I[],
  {
    startHour = DEFAULT_START_HOUR,
    endHour = DEFAULT_END_HOUR,
  }: { startHour?: number; endHour?: number } = {},
): DaySlot<I>[] {
  const dayEnd = todayAt(now, endHour);
  if (now >= dayEnd) return [];

  const ahead = meetings
    .map((meeting) => ({ meeting, end: later(meeting.startsAt, meeting.minutes) }))
    .filter(({ meeting, end }) => end > now && meeting.startsAt < dayEnd)
    .sort((a, b) => a.meeting.startsAt.getTime() - b.meeting.startsAt.getTime());

  const waiting = [...issues];
  const slots: DaySlot<I>[] = [];
  // Focus waits for the working day; a meeting before it keeps its time.
  let cursor = latest(upToQuarter(now), todayAt(now, startHour));
  for (const { meeting, end } of ahead) {
    slots.push(...fillGap(cursor, earliest(meeting.startsAt, dayEnd), waiting));
    // A meeting already under way is shown from now.
    slots.push({ kind: 'meeting', start: latest(meeting.startsAt, now), end, meeting });
    cursor = latest(cursor, upToQuarter(end));
  }
  slots.push(...fillGap(cursor, dayEnd, waiting));
  return slots;
}

/** The line above the plan before the working day starts. */
export type EarlyNote = { kind: 'meeting-now'; title: string } | { kind: 'starts-at' } | null;

/**
 * What to say above the plan while it is early: a meeting under way now
 * comes first ("Before your day: Release planning, now"), so the note never
 * says the day starts later above an entry marked Now; otherwise when the
 * day starts. Once the day has started there is nothing to say.
 */
export function earlyNote<I extends PlanIssue>(
  slots: readonly DaySlot<I>[],
  now: Date,
  dayStart: Date,
): EarlyNote {
  if (now >= dayStart) return null;
  const underWay = slots.find(
    (slot) => slot.kind === 'meeting' && slot.start <= now && now < slot.end,
  );
  return underWay?.kind === 'meeting'
    ? { kind: 'meeting-now', title: underWay.meeting.title }
    : { kind: 'starts-at' };
}
