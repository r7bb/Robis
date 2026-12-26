import { daysSince, type IssueStatus, isStuck, STUCK_STATUSES } from '@robis/shared';
import type { Locale } from './i18n/locales.ts';
import { translate, translatePlural } from './i18n/translate.ts';

/**
 * How long an issue has sat in its status, as a span ("3 days"), for a
 * line like "In progress for 3 days". Rounded down, so "1 day" means a
 * full day has passed. A clock a little ahead never makes it negative.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const MONTH = 30 * DAY;
const WEEKS_BEFORE_MONTHS = 8;

export function timeInStatus(
  since: string | Date,
  now: Date = new Date(),
  locale: Locale = 'en',
): string {
  return spanInWords(now.getTime() - new Date(since).getTime(), locale);
}

/** A span in milliseconds as words, by the same steps: "less than an hour", "3 days". */
export function spanInWords(ms: number, locale: Locale = 'en'): string {
  const span = Math.max(0, ms);
  if (span < HOUR) return translate(locale, 'span.underHour');
  if (span < DAY) return translatePlural(locale, 'span.hours', Math.floor(span / HOUR));
  if (span < 2 * WEEK) return translatePlural(locale, 'span.days', Math.floor(span / DAY));
  if (span < WEEKS_BEFORE_MONTHS * WEEK) {
    return translatePlural(locale, 'span.weeks', Math.floor(span / WEEK));
  }
  return translatePlural(locale, 'span.months', Math.floor(span / MONTH));
}

/** The mark on a card stuck a while: short on the card, whole when read aloud. */
export type StuckMark = { text: string; title: string };

/** A column where work can stall, each said in a sentence of its own. */
type Stall = (typeof STUCK_STATUSES)[number];
const isStall = (status: IssueStatus): status is Stall =>
  (STUCK_STATUSES as readonly IssueStatus[]).includes(status);

/**
 * The quiet mark on a card that has sat a week or more in progress or in
 * review: "9d here" on the card, "In progress for 9 days" to read aloud.
 * Nothing for any other column, inside a week, or for a card the server
 * has not yet dated (one made offline). The rule is the shared `isStuck`,
 * the same the board's Stuck filter uses.
 */
export function stuckMark(
  status: IssueStatus,
  since: string | Date | null | undefined,
  now: Date = new Date(),
  locale: Locale = 'en',
): StuckMark | null {
  if (!since || !isStall(status) || !isStuck({ status, statusSince: since }, now)) return null;
  return {
    text: translate(locale, 'stuck.text', { count: String(daysSince(since, now)) }),
    title: translate(locale, `stuck.${status}`, { span: timeInStatus(since, now, locale) }),
  };
}
