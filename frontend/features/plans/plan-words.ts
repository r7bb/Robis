import type { PlanRole } from '@robis/shared';
import { dateFormat } from '../../lib/i18n/format.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import { type PluralKey, translate, translatePlural } from '../../lib/i18n/translate.ts';
import { type DaysOff, endDayOf, workDayOn } from '../../lib/work-days.ts';

/**
 * The words the plan screens share, so each kind of work reads the same
 * everywhere, in the reader's language. English is the default, which the
 * landing's planner demo keeps.
 */

export const ROLE_LABELS: Record<PlanRole, string> = {
  design: 'Design',
  frontend: 'Front end',
  backend: 'Back end',
  testing: 'Testing',
};

/** A kind of work by name in the chosen language; English is ROLE_LABELS. */
export function roleLabel(role: PlanRole, locale: Locale = 'en'): string {
  return translate(locale, `plan.role.${role}`);
}

/** A count as the language writes it ("2.5", "2,5"), never grouped, as it always read. */
function numbers(locale: Locale): (n: number) => string {
  const format = new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 20 });
  return (n) => format.format(n);
}

function counted(locale: Locale, key: PluralKey, count: number, vars?: Record<string, string>) {
  return translatePlural(locale, key, count, vars, numbers(locale));
}

/** A text field on the plan screens. */
export const FIELD =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/** A chip that is on or off (aria-pressed), such as a kind of work or a wait. */
export const TOGGLE_CHIP =
  'rounded-full border border-line px-2 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:cursor-not-allowed disabled:opacity-40 aria-pressed:border-accent aria-pressed:bg-accent/10 aria-pressed:text-content';

/** "1 day", "2.5 days". */
export function daysLabel(days: number, locale: Locale = 'en'): string {
  return counted(locale, 'plan.days', days);
}

/** "1 working day", "14.5 working days". */
export function workingDaysLabel(days: number, locale: Locale = 'en'): string {
  return counted(locale, 'plan.workingDays', days);
}

/** A working day counted from the start, as people say it: day 1 is the first. */
export function dayRange(start: number, end: number, locale: Locale = 'en'): string {
  const first = Math.floor(start) + 1;
  const last = Math.max(first, Math.ceil(end));
  return first === last
    ? translate(locale, 'plan.dayNumber', { day: first })
    : translate(locale, 'plan.dayNumbers', { first, last });
}

/** A day on the plan's calendar, as "Mon 4 Jan". */
export function planDay(day: string): string {
  return dateFormat({ weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

/** The days a task runs, on the calendar, when the plan starts on `start`. */
export function dateRange(
  start: string,
  from: number,
  end: number,
  off?: DaysOff,
  locale: Locale = 'en',
): string {
  const first = workDayOn(start, from, off);
  const last = endDayOf(start, from, end, off);
  return first === last
    ? planDay(first)
    : translate(locale, 'plan.dateRange', { first: planDay(first), last: planDay(last) });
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
  locale: Locale = 'en',
): string | null {
  const parts = people.flatMap(({ id, name }) => {
    const theirs = tasks.filter((t) => t.assigneeId === id);
    if (!theirs.length) return [];
    const from = Math.floor(Math.min(...theirs.map((t) => t.start)));
    const until = Math.max(...theirs.map((t) => t.end));
    const during = [...(away.get(id) ?? [])].filter((day) => day >= from && day < until).length;
    return during ? [counted(locale, 'plan.awayPerson', during, { name })] : [];
  });
  return parts.length ? translate(locale, 'plan.awayNote', { people: parts.join(', ') }) : null;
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
  locale: Locale = 'en',
): string | null {
  const during = [...(days ?? [])].filter((day) => day < finishDay).sort((a, b) => a - b);
  if (!during.length) return null;
  const shown = during.slice(0, AWAY_DAYS_SHOWN).map((day) => planDay(workDayOn(start, day, off)));
  const more = during.length - shown.length;
  const list = shown.join('; ');
  return more
    ? counted(locale, 'plan.laneAwayMore', more, { days: list })
    : translate(locale, 'plan.laneAway', { days: list });
}

const PROBLEMS = {
  planner_unavailable: 'plan.problem.unavailable',
  plan_refused: 'plan.problem.refused',
  rate_limited: 'plan.problem.rateLimited',
  bad_assignee: 'plan.problem.badAssignee',
  plan_loop: 'plan.problem.loop',
} as const;

/** Why a plan could not be drafted or filed, in words for the person waiting. */
export function planProblem(
  code: string | undefined,
  fallback: string,
  locale: Locale = 'en',
): string {
  return code !== undefined && Object.hasOwn(PROBLEMS, code)
    ? translate(locale, PROBLEMS[code as keyof typeof PROBLEMS])
    : fallback;
}
