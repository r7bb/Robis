import { isClosed } from '@robis/shared';
import { dateFormat, formatLocale } from './i18n/format.ts';
import type { Locale } from './i18n/locales.ts';
import { translate, translatePlural } from './i18n/translate.ts';

/**
 * How a due day reads (C1): relative while it is near, a date once it is
 * not, and marked when it has passed. Days are calendar days, compared as
 * `YYYY-MM-DD` strings, so there is no time of day or zone to get wrong.
 */

export type DueTone = 'overdue' | 'soon' | 'later' | 'done';

const DAY_MS = 86_400_000;
/** Within this many days ahead, a due day reads as "in N days". */
const SOON_DAYS = 6;

/** Today on the viewer's own calendar, as `YYYY-MM-DD`. */
export function localToday(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Whole days from `from` to `to`, both `YYYY-MM-DD`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

function shortDate(day: string): string {
  return dateFormat({ day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

/**
 * The words for a due day, and how loudly to show them. Work that is done
 * or cancelled is never overdue: its date is shown, quietly. In the chosen
 * language, like the date itself.
 */
export function describeDue(
  dueOn: string,
  today: string,
  finished = false,
): { text: string; tone: DueTone } {
  const locale = formatLocale();
  const on = () => translate(locale, 'due.on', { date: shortDate(dueOn) });
  if (finished) return { text: on(), tone: 'done' };
  const days = daysBetween(today, dueOn);
  if (days < 0) return { text: translatePlural(locale, 'due.overdue', -days), tone: 'overdue' };
  if (days === 0) return { text: translate(locale, 'due.today'), tone: 'soon' };
  if (days === 1) return { text: translate(locale, 'due.tomorrow'), tone: 'soon' };
  if (days <= SOON_DAYS) {
    return { text: translate(locale, 'due.inDays', { count: days }), tone: 'soon' };
  }
  return { text: on(), tone: 'later' };
}

/** `day` moved on by `days`, both `YYYY-MM-DD`. */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

const FRIDAY = 5;
const MONDAY = 1;
const WEEK = 7;

/** The coming `weekday` (0 Sunday): today when it is that day, unless `after` asks for a later one. */
function comingWeekday(today: string, weekday: number, after = false): string {
  const now = new Date(`${today}T00:00:00Z`).getUTCDay();
  const ahead = (weekday - now + WEEK) % WEEK;
  return addDays(today, ahead === 0 && after ? WEEK : ahead);
}

/**
 * The due days picked most, one tap each: today, tomorrow, the coming
 * Friday (the end of this week) and the coming Monday (the start of the
 * next). A day already named is not named twice, so on a Thursday Friday
 * is just Tomorrow.
 */
export function quickDueDays(
  today: string,
  locale: Locale = 'en',
): { label: string; day: string }[] {
  const days = [
    { label: translate(locale, 'due.quick.today'), day: today },
    { label: translate(locale, 'due.quick.tomorrow'), day: addDays(today, 1) },
    // This week's Friday: today, on a Friday, so not named again.
    { label: translate(locale, 'due.quick.friday'), day: comingWeekday(today, FRIDAY) },
    // Next week's Monday: a week on, on a Monday.
    { label: translate(locale, 'due.quick.monday'), day: comingWeekday(today, MONDAY, true) },
  ];
  return days.filter((one, index) => days.findIndex((other) => other.day === one.day) === index);
}

/** How many of these are past their due day and not yet done or cancelled. */
export function lateCount(
  items: readonly { dueOn?: string | null; status: string }[],
  today: string,
): number {
  return items.filter((item) => item.dueOn && item.dueOn < today && !isClosed(item.status)).length;
}
