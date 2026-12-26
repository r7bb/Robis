import { addDays } from './due-date.ts';
import type { Locale } from './i18n/locales.ts';
import { translate } from './i18n/translate.ts';

const SATURDAY = 6;
const SUNDAY = 0;

function isWeekend(day: string): boolean {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === SATURDAY || weekday === SUNDAY;
}

const DAY_NAME: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
};
const dayNames: Record<Locale, Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat('en-GB', DAY_NAME),
  es: new Intl.DateTimeFormat('es', DAY_NAME),
};

/**
 * The first working day back after a stretch away that takes in `today`: a
 * weekend between two days away is part of the stretch, so Friday and the
 * Monday after are one break, back on Tuesday.
 */
export function backOn(days: ReadonlySet<string>, today: string): string {
  let at = today;
  for (;;) {
    const next = addDays(at, 1);
    if (days.has(next)) {
      at = next;
      continue;
    }
    if (!isWeekend(next)) return next;
    // A weekend: part of the stretch only if more days away follow it.
    let after = next;
    while (isWeekend(after)) after = addDays(after, 1);
    if (!days.has(after)) return after;
    at = after;
  }
}

/**
 * What a name says about time away: away today (and when back), away
 * tomorrow, or nothing. `today` is the viewer's own day.
 */
export function awayLine(
  timeOff: readonly string[] | undefined,
  today: string,
  locale: Locale = 'en',
): string | null {
  if (!timeOff?.length) return null;
  const days = new Set(timeOff);
  if (days.has(today)) {
    const back = dayNames[locale].format(new Date(`${backOn(days, today)}T00:00:00Z`));
    return translate(locale, 'away.today', { day: back });
  }
  return days.has(addDays(today, 1)) ? translate(locale, 'away.tomorrow') : null;
}

/** Who of `people` is away on `day`, in the order given. */
export function awayOn<T extends { timeOff?: readonly string[] }>(
  people: readonly T[],
  day: string,
): T[] {
  return people.filter((person) => person.timeOff?.includes(day));
}

/**
 * A word on an open issue whose assignee is away the day it is due, so the
 * day can be moved or the work handed on in time. Null otherwise.
 */
export function awayOnDueLine(
  assignee: { name: string; timeOff?: readonly string[] } | null | undefined,
  dueOn: string | null,
  locale: Locale = 'en',
): string | null {
  if (!assignee || !dueOn || !assignee.timeOff?.includes(dueOn)) return null;
  return translate(locale, 'away.onDue', { name: assignee.name });
}

/**
 * The first working day the assignee is back after the break that takes in
 * the due day, to move the issue to; null when they are not away that day.
 */
export function backAfterDue(
  assignee: { timeOff?: readonly string[] } | null | undefined,
  dueOn: string | null,
): string | null {
  if (!assignee || !dueOn || !assignee.timeOff?.includes(dueOn)) return null;
  return backOn(new Set(assignee.timeOff), dueOn);
}

/**
 * The same for a board card, whose issue names its assignee by id and name
 * and whose members' days away come by id: null once it is finished.
 */
export function cardAwayLine(
  issue: { assigneeId?: string | null; assigneeName?: string | null; dueOn?: string | null },
  timeOff: ReadonlyMap<string, readonly string[]> | undefined,
  finished: boolean,
  locale: Locale = 'en',
): string | null {
  if (finished || !issue.assigneeId || !issue.assigneeName) return null;
  const assignee = { name: issue.assigneeName, timeOff: timeOff?.get(issue.assigneeId) };
  return awayOnDueLine(assignee, issue.dueOn ?? null, locale);
}

/**
 * A person's name as an assignee picker shows it: "Ana (away today, back
 * Tue 12 Jan)" or "Ana (away tomorrow)", so work is not handed to someone
 * who is not there. Just the name otherwise.
 */
export function pickerName(
  person: { name: string; timeOff?: readonly string[] },
  today: string,
  locale: Locale = 'en',
): string {
  const away = awayLine(person.timeOff, today, locale);
  return away ? `${person.name} (${away.charAt(0).toLowerCase()}${away.slice(1)})` : person.name;
}

/**
 * Over a conversation's box: who in it is away, so nobody waits on a reply
 * that is not coming. "Ana is away today, back Wed 23 Dec." for one person;
 * for more, each name with "away today" or "away tomorrow". Null when
 * nobody is.
 */
export function awayNotice(
  people: readonly { name: string; timeOff?: readonly string[] }[],
  today: string,
  locale: Locale = 'en',
): string | null {
  const away = people.flatMap((person) => {
    const line = awayLine(person.timeOff, today, locale);
    return line ? [{ name: person.name, line }] : [];
  });
  const [only] = away;
  if (!only) return null;
  const lower = (line: string) => `${line.charAt(0).toLowerCase()}${line.slice(1)}`;
  if (away.length === 1)
    return translate(locale, 'away.noticeOne', { name: only.name, line: lower(only.line) });
  const list = away.map(({ name, line }) => `${name}, ${lower(line)}`).join('; ');
  return translate(locale, 'away.noticeMany', { list });
}

/** The hour pushes start again on the day back, on the device's clock, as "until morning". */
const BACK_HOUR = 9;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * When you are away `today`, the morning you are back: 09:00 on the local
 * clock of the first working day back, for pausing pushes until then. Null
 * when you are not away today, or are back further off than a pause may run.
 */
export function backMorning(
  timeOff: readonly string[] | undefined,
  today: string,
  now: Date,
  maxDays: number,
): { day: string; at: Date } | null {
  if (!timeOff?.includes(today)) return null;
  const day = backOn(new Set(timeOff), today);
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
  const at = new Date(year, month - 1, date, BACK_HOUR);
  return at.getTime() - now.getTime() <= maxDays * DAY_MS ? { day, at } : null;
}

/** How many issues the line names before it says how many more. */
const DUE_AWAY_SHOWN = 3;

/**
 * Your open issues due on a day you said you are away, from today on, so
 * they can be moved or handed on before you go: "Due while you are away:
 * WR-25 (Thu 24 Dec), WR-31 (Mon 28 Dec)." Null when none are.
 */
export function dueWhileAway(
  issues: readonly { key: string; dueOn: string | null }[],
  timeOff: readonly string[] | undefined,
  today: string,
): string | null {
  const parts = dueWhileAwayParts(issues, timeOff, today);
  if (!parts) return null;
  const more = parts.more ? ` and ${parts.more} more` : '';
  return `Due while you are away: ${parts.named.join(', ')}${more}.`;
}

/**
 * The same, in pieces: each named issue as "WR-25 (Thu 24 Dec)", to be kept
 * on one line, and how many more there are.
 */
export function dueWhileAwayParts(
  issues: readonly { key: string; dueOn: string | null }[],
  timeOff: readonly string[] | undefined,
  today: string,
  locale: Locale = 'en',
): { named: string[]; more: number } | null {
  const due = dueOnDaysAway(issues, timeOff, today);
  if (!due.length) return null;
  const named = due
    .slice(0, DUE_AWAY_SHOWN)
    .map((issue) => `${issue.key} (${shortDay(issue.dueOn ?? today, locale)})`);
  return { named, more: due.length - named.length };
}

/** The issues due on a day away, from today on, in the order given. */
function dueOnDaysAway<T extends { dueOn: string | null }>(
  issues: readonly T[],
  timeOff: readonly string[] | undefined,
  today: string,
): T[] {
  if (!timeOff?.length) return [];
  const away = new Set(timeOff);
  return issues.filter((issue) => issue.dueOn && issue.dueOn >= today && away.has(issue.dueOn));
}

/** One issue's due day, moved off a day away. */
export type AwayMove = { id: string; workspaceId: string; key: string; from: string; to: string };

/**
 * Where each issue due on a day away would go: the first working day back
 * after the stretch away that takes in its due day (weekends between days
 * away count as part of the stretch, as `backOn` has it). Workspace days
 * off are not counted, as this reaches across workspaces.
 */
export function movesToBack(
  issues: readonly { id: string; workspaceId: string; key: string; dueOn: string | null }[],
  timeOff: readonly string[] | undefined,
  today: string,
): AwayMove[] {
  const away = new Set(timeOff ?? []);
  return dueOnDaysAway(issues, timeOff, today).map((issue) => {
    const from = issue.dueOn ?? today;
    return {
      id: issue.id,
      workspaceId: issue.workspaceId,
      key: issue.key,
      from,
      to: backOn(away, from),
    };
  });
}

/**
 * What was done, said after: "Moved WR-25 to Tue 29 Dec.", "Moved 3 issues
 * to Tue 29 Dec." or, when breaks end on different days, "Moved 3 issues to
 * the first day back from each break."
 */
export function movedLine(moves: readonly AwayMove[], locale: Locale = 'en'): string {
  const days = new Set(moves.map((move) => move.to));
  const count = moves.length;
  if (days.size > 1) return translate(locale, 'away.movedEach', { count });
  const day = shortDay(moves[0]!.to, locale);
  if (count === 1) return translate(locale, 'away.movedKey', { key: moves[0]!.key, day });
  return translate(locale, 'away.movedMany', { count, day });
}

/** The days "this week" looks across, today included, as "due this week" does. */
const WEEK_DAYS = 7;

/**
 * How many working days in the seven from `today` a person is away, for the
 * word beside their load: a day away on a weekend takes no work away.
 */
export function awayDaysThisWeek(timeOff: readonly string[] | undefined, today: string): number {
  if (!timeOff?.length) return 0;
  const away = new Set(timeOff);
  let count = 0;
  for (let at = 0, day = today; at < WEEK_DAYS; at += 1, day = addDays(day, 1)) {
    if (away.has(day) && !isWeekend(day)) count += 1;
  }
  return count;
}

/** "Wed 23 Dec", as the away lines say a day. */
export function shortDay(day: string, locale: Locale = 'en'): string {
  return dayNames[locale].format(new Date(`${day}T00:00:00Z`));
}
