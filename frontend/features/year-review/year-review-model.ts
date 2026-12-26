import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { type ActivityDay, longestRunOf } from '../profiles/activity-grid-model.ts';

/**
 * The year in review, worked out from your days and counts: how many days
 * you were here, your longest run, your busiest day, month and weekday,
 * and which slides there is something to show on. Plain dates on your own
 * calendar, so the same answer wherever it is drawn.
 */

export type YearCounts = {
  year: number;
  days: readonly ActivityDay[];
  finished: number;
  opened: number;
  comments: number;
  messages: number;
  documents: number;
  posts: number;
  projects: readonly { id: string; name: string; finished: number }[];
};

export type YearStats = {
  activeDays: number;
  total: number;
  longestRun: number;
  busiestDay: ActivityDay | null;
  /** January first. */
  months: number[];
  busiestMonth: number | null;
  /** Monday first. */
  weekdays: number[];
  busiestWeekday: number | null;
};

export type Slide = 'intro' | 'days' | 'issues' | 'words' | 'rhythm' | 'summary' | 'quiet';

/**
 * The tag a year's dates and numbers are written in: English as it always
 * read (day before month, whatever the browser's region), Spanish as Spain
 * and Latin America both read it.
 */
const YEAR_TAG: Record<Locale, string> = { en: 'en-GB', es: 'es' };

/** Monday first, as a plural: "Tuesdays", "los martes". */
const WEEKDAYS_KEYS: readonly MessageKey[] = [
  'yearReview.weekday.mon',
  'yearReview.weekday.tue',
  'yearReview.weekday.wed',
  'yearReview.weekday.thu',
  'yearReview.weekday.fri',
  'yearReview.weekday.sat',
  'yearReview.weekday.sun',
];

/** The index of the largest count, the earliest on a tie; null when all are none. */
function busiestOf(counts: readonly number[]): number | null {
  let best: number | null = null;
  counts.forEach((count, index) => {
    if (count > 0 && (best === null || count > (counts[best] ?? 0))) best = index;
  });
  return best;
}

/** Only the days of `year` that have something in them. */
function daysOfYear(days: readonly ActivityDay[], year: number): ActivityDay[] {
  const prefix = `${year}-`;
  return days.filter((d) => d.count > 0 && d.day.startsWith(prefix));
}

export function yearStats(days: readonly ActivityDay[], year: number): YearStats {
  const mine = daysOfYear(days, year);
  const months = Array.from({ length: 12 }, () => 0);
  const weekdays = Array.from({ length: 7 }, () => 0);
  let busiestDay: ActivityDay | null = null;
  for (const d of mine) {
    const date = new Date(`${d.day}T12:00:00Z`);
    months[date.getUTCMonth()] = (months[date.getUTCMonth()] ?? 0) + d.count;
    const weekday = (date.getUTCDay() + 6) % 7;
    weekdays[weekday] = (weekdays[weekday] ?? 0) + d.count;
    if (!busiestDay || d.count > busiestDay.count) busiestDay = d;
  }
  return {
    activeDays: mine.length,
    total: mine.reduce((sum, d) => sum + d.count, 0),
    longestRun: longestRunOf(mine),
    busiestDay,
    months,
    busiestMonth: busiestOf(months),
    weekdays,
    busiestWeekday: busiestOf(weekdays),
  };
}

/** The slides with something to show, in order; a quiet year gets one kind slide. */
export function slidesFor(counts: YearCounts, stats: YearStats): Slide[] {
  const words = counts.comments + counts.messages + counts.documents + counts.posts;
  const issues = counts.finished + counts.opened;
  if (stats.activeDays === 0 && words === 0 && issues === 0) return ['intro', 'quiet'];
  const slides: Slide[] = ['intro'];
  if (stats.activeDays > 0) slides.push('days');
  if (issues > 0) slides.push('issues');
  if (words > 0) slides.push('words');
  if (stats.busiestMonth !== null) slides.push('rhythm');
  slides.push('summary');
  return slides;
}

/** The key of a few words for the year, from its shape: the first that fits. */
function yearTitleKey(stats: YearStats, counts: YearCounts): MessageKey {
  if (stats.longestRun >= 30) return 'yearTitle.month';
  if (stats.activeDays >= 150) return 'yearTitle.mostDays';
  if (stats.longestRun >= 7) return 'yearTitle.week';
  if (counts.finished >= 50) return 'yearTitle.done';
  if (counts.messages + counts.comments >= 200) return 'yearTitle.talking';
  if (stats.activeDays > 0) return 'yearTitle.counted';
  return 'yearTitle.quiet';
}

/** A few words for the year, in the reader's language. */
export function yearTitle(stats: YearStats, counts: YearCounts, locale: Locale = 'en'): string {
  return translate(locale, yearTitleKey(stats, counts));
}

/** "Tuesday 4 March", "martes, 4 de marzo", for a plain date. */
export function longDay(day: string, locale: Locale = 'en'): string {
  return new Intl.DateTimeFormat(YEAR_TAG[locale], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`));
}

/** A month by its place, January first, as a heading starts it: "March", "Marzo". */
export function monthName(month: number, locale: Locale = 'en'): string {
  const name = new Intl.DateTimeFormat(YEAR_TAG[locale], { month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2026, month, 15)),
  );
  return name.charAt(0).toLocaleUpperCase(YEAR_TAG[locale]) + name.slice(1);
}

/** "And Tuesdays were your day.", for a weekday by its place, Monday first. */
export function weekdayLine(weekday: number, locale: Locale = 'en'): string {
  const days = translate(locale, WEEKDAYS_KEYS[weekday] ?? 'yearReview.weekday.mon');
  return translate(locale, 'yearReview.weekdayLine', { days });
}

/** A count as the year's picture writes it: "1,234" in English, "1234" or "12.345" in Spanish. */
export function yearNumber(count: number, locale: Locale = 'en'): string {
  return new Intl.NumberFormat(YEAR_TAG[locale]).format(count);
}

/**
 * The year to look back on: this one, except in January, when the year
 * worth reviewing is the one just finished.
 */
export function reviewYear(now: Date): number {
  return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
}

/** December and January, when the feed offers the year in review. */
export function inReviewSeason(now: Date): boolean {
  return now.getMonth() === 11 || now.getMonth() === 0;
}

/** How long before the year's last day an account must have been made for a look back. */
const REVIEW_MIN_DAYS = 30;

/**
 * Whether someone was there long enough for a year in review: their account
 * made at least `REVIEW_MIN_DAYS` before the year's last day. A visitor's
 * sandbox, or anyone who joined in the year's last weeks, has too little to
 * look back on. Not known yet (an older kept answer) counts as long enough.
 */
export function longEnoughForReview(joinedAt: string | null, year: number): boolean {
  if (joinedAt === null) return true;
  const line = Date.UTC(year, 11, 31) - REVIEW_MIN_DAYS * 86_400_000;
  return Date.parse(joinedAt) <= line;
}
