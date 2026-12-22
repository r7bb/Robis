import type { PlanRole } from '@robis/shared';
import { dateFormat } from '../../lib/i18n/format.ts';
import { type DaysOff, endDayOf, workDayOn } from '../../lib/work-days.ts';

/** The words the plan screens share, so each kind of work reads the same everywhere. */

export const ROLE_LABELS: Record<PlanRole, string> = {
  design: 'Design',
  frontend: 'Front end',
  backend: 'Back end',
  testing: 'Testing',
};

export const PLATFORM_LABELS = {
  web: 'A website or web app',
  phone: 'A phone app',
  api: 'An API for other apps',
} as const;

/** A text field on the plan screens. */
export const FIELD =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/** A chip that is on or off (aria-pressed), such as a kind of work or a wait. */
export const TOGGLE_CHIP =
  'rounded-full border border-line px-2 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:cursor-not-allowed disabled:opacity-40 aria-pressed:border-accent aria-pressed:bg-accent/10 aria-pressed:text-content';

/** "1 day", "2.5 days", or of another kind: "14.5 working days". */
export function daysLabel(days: number, unit = 'day'): string {
  return `${days} ${days === 1 ? unit : `${unit}s`}`;
}

/** A working day counted from the start, as people say it: day 1 is the first. */
export function dayRange(start: number, end: number): string {
  const first = Math.floor(start) + 1;
  const last = Math.max(first, Math.ceil(end));
  return first === last ? `Day ${first}` : `Days ${first} to ${last}`;
}

/** A day on the plan's calendar, as "Mon 4 Jan". */
export function planDay(day: string): string {
  return dateFormat({ weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

/** The days a task runs, on the calendar, when the plan starts on `start`. */
export function dateRange(start: string, from: number, end: number, off?: DaysOff): string {
  const first = workDayOn(start, from, off);
  const last = endDayOf(start, from, end, off);
  return first === last ? planDay(first) : `${planDay(first)} to ${planDay(last)}`;
}

/**
 * Whose days away the plan works round: "Days away worked round: Ana
 * (2 days), Ben (1 day)." A day counts when it falls between that
 * person's first task starting and their last ending, so a day away before
 * their work begins is left out. Null when nobody with a task is away then.
 */
export function awayNote(
  away: ReadonlyMap<string, ReadonlySet<number>>,
  tasks: readonly { assigneeId: string | null; start: number; end: number }[],
  people: readonly { id: string; name: string }[],
): string | null {
  const parts = people.flatMap(({ id, name }) => {
    const theirs = tasks.filter((t) => t.assigneeId === id);
    if (!theirs.length) return [];
    const from = Math.floor(Math.min(...theirs.map((t) => t.start)));
    const until = Math.max(...theirs.map((t) => t.end));
    const during = [...(away.get(id) ?? [])].filter((day) => day >= from && day < until).length;
    return during ? [`${name} (${during} ${during === 1 ? 'day' : 'days'})`] : [];
  });
  return parts.length ? `Days away worked round: ${parts.join(', ')}.` : null;
}

/** How many days away a lane names before it says how many more. */
const AWAY_DAYS_SHOWN = 3;

/**
 * A person's days away while the plan runs, for the top of their lane:
 * "Away Thu 24 Dec" or "Away Thu 24 Dec; Mon 28 Dec and 2 more". Semicolons
 * between days, as a date may hold a comma of its own.
 * Null when they are not away before it finishes.
 */
export function laneAwayLine(
  days: ReadonlySet<number> | undefined,
  finishDay: number,
  start: string,
  off?: DaysOff,
): string | null {
  const during = [...(days ?? [])].filter((day) => day < finishDay).sort((a, b) => a - b);
  if (!during.length) return null;
  const shown = during.slice(0, AWAY_DAYS_SHOWN).map((day) => planDay(workDayOn(start, day, off)));
  const more = during.length - shown.length;
  return `Away ${shown.join('; ')}${more ? ` and ${more} more` : ''}`;
}

/** Why a plan could not be drafted or filed, in words for the person waiting. */
export function planProblem(code: string | undefined, fallback: string): string {
  if (code === 'planner_unavailable')
    return 'The planner is not answering just now. Try again in a moment.';
  if (code === 'plan_refused')
    return 'The planner could not read that. Try describing the app in a sentence or two.';
  if (code === 'rate_limited')
    return 'That is a lot of plans in a minute. Wait a moment and try again.';
  if (code === 'bad_assignee')
    return 'Someone on the plan is no longer in this workspace. Pick them again.';
  if (code === 'plan_loop')
    return 'Some tasks wait for each other in a loop. Take one of those waits away.';
  return fallback;
}
