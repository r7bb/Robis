import { canonicalZone } from './calendar.ts';
import type { IssueStatus } from './domain.ts';
import { dayIn } from './meeting-soon.ts';

/**
 * Auto-close (Linear's auto-close): a board that turns it on has Robis
 * cancel an issue left waiting in To do with nothing changed on it, and
 * nothing said on it, for a number of days. Planned work, work waiting on
 * its sub-issues and work still in triage are left alone. The rule is kept
 * here, apart from the database, so it is tested on its own; the API's
 * hourly job and the board's settings both call it.
 */

/** The choices a board has, in days; off is none. */
export const AUTO_CLOSE_DAYS = [30, 60, 90, 180] as const;
export type AutoCloseDays = (typeof AUTO_CLOSE_DAYS)[number];

/** The column old work is closed from: waiting, never started. In progress is never touched. */
export const AUTO_CLOSE_STATUSES = ['TODO'] as const satisfies readonly IssueStatus[];

/** Where it goes: work dropped, not done. */
export const AUTO_CLOSE_TO = 'CANCELED' satisfies IssueStatus;

/** Why Robis moved it, kept on its audit event, so its history can say so. */
export const AUTO_CLOSE_REASON = 'untouched';

const DAY_MS = 86_400_000;

/** A board's auto-close: after how many days, and since when it has been on; both null while off. */
export type AutoCloseSetting = { afterDays: number | null; since: Date | null };

/**
 * The moment an issue must have been left alone since to be closed now:
 * `afterDays` before `now`. Null while auto-close is off, or when it was
 * turned on more recently than that, so turning it on gives everything
 * already waiting a full stretch before anything closes.
 */
export function untouchedBefore(setting: AutoCloseSetting, now: Date): Date | null {
  if (setting.afterDays === null || setting.since === null) return null;
  const cutoff = new Date(now.getTime() - setting.afterDays * DAY_MS);
  return setting.since > cutoff ? null : cutoff;
}

/** A cycle as auto-close reads it: its days, on its own calendar. */
type CycleDays = { startsOn: string; endsOn: string; timeZone: string };

/** Whether a cycle is running or still to come on its own calendar: work in it is planned. */
export function cycleNotOver(cycle: CycleDays, now: Date): boolean {
  return cycle.endsOn >= dayIn(now, canonicalZone(cycle.timeZone) ?? 'UTC');
}

/** What auto-close needs to know of an issue. */
export type AutoCloseCandidate = {
  status: string;
  /** Whether it waits in its board's triage inbox, where only a decision may close it. */
  inTriage: boolean;
  /** Its last change. */
  updatedAt: Date;
  /** When the latest comment on it was written or changed; null for none. */
  lastCommentAt: Date | null;
  /** The cycle it is in, or null. */
  cycle: CycleDays | null;
  /** How many of its sub-issues are not yet done or cancelled. */
  openSubIssues: number;
};

/**
 * Whether Robis should cancel this issue now under the board's setting: it
 * waits in To do, out of triage, in no cycle running or to come, with every
 * sub-issue finished, and neither it nor its comments have changed since
 * the stretch began.
 */
export function closesAsUntouched(
  issue: AutoCloseCandidate,
  setting: AutoCloseSetting,
  now: Date,
): boolean {
  const before = untouchedBefore(setting, now);
  if (!before) return false;
  if (!(AUTO_CLOSE_STATUSES as readonly string[]).includes(issue.status)) return false;
  if (issue.inTriage || issue.openSubIssues > 0) return false;
  if (issue.cycle && cycleNotOver(issue.cycle, now)) return false;
  if (issue.updatedAt > before) return false;
  return issue.lastCommentAt === null || issue.lastCommentAt <= before;
}

/**
 * When auto-close counts from, as a change to the board leaves it: now
 * when the change turns it on, cleared when it turns it off, else as it
 * was (a change of the number of days keeps the day it was turned on).
 * Asked to take older issues too, it counts from the start of time; asked
 * not to, from now.
 */
export function autoCloseSinceFor(
  before: number | null,
  after: number | null | undefined,
  now: Date,
  olderToo?: boolean,
): { autoCloseSince?: Date | null } {
  if (after === null) return { autoCloseSince: null };
  const on = after !== undefined || before !== null;
  // Asked outright: from the start of time, or from now.
  if (on && olderToo !== undefined) return { autoCloseSince: olderToo ? AUTO_CLOSE_ANY_AGE : now };
  if (after !== undefined && before === null) return { autoCloseSince: now };
  return {};
}

/** Counting from here, every issue untouched long enough is taken, however old. */
export const AUTO_CLOSE_ANY_AGE = new Date(0);

/** Whether the board's auto-close takes older issues too: it counts from the start of time. */
export function autoCloseTakesOlder(since: Date | null): boolean {
  return since !== null && since.getTime() <= AUTO_CLOSE_ANY_AGE.getTime();
}
