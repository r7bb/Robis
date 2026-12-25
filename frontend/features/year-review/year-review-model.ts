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

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const WEEKDAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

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

/** A few words for the year, from its shape: the first that fits. */
export function yearTitle(stats: YearStats, counts: YearCounts): string {
  if (stats.longestRun >= 30) return 'A month without missing a day';
  if (stats.activeDays >= 150) return 'Here most days';
  if (stats.longestRun >= 7) return 'A week at a time, and then some';
  if (counts.finished >= 50) return 'A year of getting things done';
  if (counts.messages + counts.comments >= 200) return 'The one who kept everyone talking';
  if (stats.activeDays > 0) return 'Every day you were here counted';
  return 'A quiet year here';
}

/** "Tuesday 4 March", for a plain date. */
export function longDay(day: string): string {
  const date = new Date(`${day}T12:00:00Z`);
  const weekday = WEEKDAY_NAMES[(date.getUTCDay() + 6) % 7];
  return `${weekday} ${date.getUTCDate()} ${MONTH_NAMES[date.getUTCMonth()]}`;
}

/** "1 thing", "2 things". */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString('en-GB')} ${count === 1 ? one : many}`;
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
