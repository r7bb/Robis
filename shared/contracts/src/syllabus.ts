import { shiftDay } from './auto-cycles.ts';
import {
  CHECKIN_EVERY_WEEKS_DEFAULT,
  CHECKIN_EVERY_WEEKS_MAX,
  CHECKIN_EVERY_WEEKS_MIN,
  weekdayOfDay,
} from './checkins.ts';
import { withoutHiddenMarks } from './hidden-marks.ts';
import { MILESTONE_NAME_MAX, MILESTONES_PER_BOARD } from './http/milestones.ts';

/**
 * A course's schedule, pasted as plain text: one item a line, a date and
 * then its title.
 *
 *   2027-02-03 Project proposal
 *   3 Feb 2027 Check in
 *   Feb 17: First prototype
 *
 * A line whose title starts with "Check in" (or "Revisión") is a check in
 * round; any other is a milestone. Blank lines and lines starting with #
 * are skipped. A date without a year takes the year that puts it nearest
 * after the line before it (or today, for the first). Problems are named
 * by line, as the roster reader names them, and nothing is published
 * while there are any. No React and no database here.
 */

/** Items one schedule holds at most. */
export const SYLLABUS_ITEMS_MAX = 60;
/** The longest line read, in characters. */
export const SYLLABUS_LINE_MAX = 200;
/** The whole text at most, in characters: every item at full length, with room for notes. */
export const SYLLABUS_TEXT_MAX = 20_000;
/** Problems named at most: past these the text is not worth reading line by line. */
export const SYLLABUS_PROBLEMS_MAX = 50;
/** A title becomes a milestone's name, so it keeps to a milestone name's length. */
export const SYLLABUS_TITLE_MAX = MILESTONE_NAME_MAX;

export const SYLLABUS_KINDS = ['milestone', 'checkin'] as const;
export type SyllabusKind = (typeof SYLLABUS_KINDS)[number];

export const SYLLABUS_PROBLEMS = [
  'too_long',
  'line_too_long',
  'no_date',
  'bad_date',
  'no_title',
  'title_too_long',
  'too_many_items',
  /** More milestones than one board keeps: the schedule could never be added. */
  'too_many_milestones',
  /** More problems than are worth naming: this line and the rest were not read. */
  'too_many_problems',
  /** Two milestones with one name: on a board they would be one. */
  'same_title',
  /** Two check in rounds on one day. */
  'same_day',
] as const;
export type SyllabusProblem = { line: number; problem: (typeof SYLLABUS_PROBLEMS)[number] };

export type SyllabusItem = {
  /** The line it came from, the first being 1. */
  line: number;
  /** A calendar day, `2027-02-03`. */
  on: string;
  kind: SyllabusKind;
  title: string;
};

/** An item as a published schedule keeps it: its line was only for the instructor. */
export type ScheduleEntry = Omit<SyllabusItem, 'line'>;

export type ParsedSyllabus = { items: SyllabusItem[]; problems: SyllabusProblem[] };

/** Years a schedule may name: a typo such as 2207 is a problem, not a date. */
const YEARS = { from: 2000, to: 2100 };
/** A date without a year may fall this many days before the line above it (or today). */
const YEARLESS_BACK_DAYS = 60;

const MONTHS: Readonly<Record<string, number>> = {
  jan: 1,
  january: 1,
  ene: 1,
  enero: 1,
  feb: 2,
  february: 2,
  febrero: 2,
  mar: 3,
  march: 3,
  marzo: 3,
  apr: 4,
  april: 4,
  abr: 4,
  abril: 4,
  may: 5,
  mayo: 5,
  jun: 6,
  june: 6,
  junio: 6,
  jul: 7,
  july: 7,
  julio: 7,
  aug: 8,
  august: 8,
  ago: 8,
  agosto: 8,
  sep: 9,
  sept: 9,
  september: 9,
  septiembre: 9,
  set: 9,
  setiembre: 9,
  oct: 10,
  october: 10,
  octubre: 10,
  nov: 11,
  november: 11,
  noviembre: 11,
  dec: 12,
  december: 12,
  dic: 12,
  diciembre: 12,
};

/** Where a date may end: before a space, a separator or the end of the line. */
const END = '(?=[\\s,:;|]|$)';
const ISO = new RegExp(`^(\\d{4})-(\\d{1,2})-(\\d{1,2})${END}`);
const DAY_MONTH = new RegExp(
  `^(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:de\\s+)?(\\p{L}{3,10})\\.?(?:,?\\s+(?:de\\s+)?(\\d{4}))?${END}`,
  'iu',
);
const MONTH_DAY = new RegExp(
  `^(\\p{L}{3,10})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?${END}`,
  'iu',
);
/** A weekday before the date ("Wed 3 Feb", "miércoles 3 de febrero"), read past. */
const WEEKDAY =
  /^(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday|lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo)\.?,?\s+/iu;
/** What may stand between the date and the title: spaces, a colon, a comma, a bar or a dash. */
const SEPARATOR = /^[\s,:;|.\-\u2013\u2014]+/u;
const CHECK_IN = /^(?:check[\s-]?ins?|revisi[oó]n)(?![\p{L}\p{N}])/iu;
/**
 * Characters taken out of titles: control characters (C0 and C1), line and
 * paragraph separators, the Arabic letter mark and the tag characters.
 */
const CONTROL =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: removing them is the point
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u061C\u2028\u2029\u{E0000}-\u{E007F}]/gu;

const pad = (n: number) => String(n).padStart(2, '0');

/** A real calendar day in the years allowed, as `2027-02-03`, or null. */
function realDay(year: number, month: number, day: number): string | null {
  if (year < YEARS.from || year > YEARS.to || month < 1 || month > 12 || day < 1) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** A month and day given the year that puts it nearest on or after a while before `anchor`. */
function withYear(month: number, day: number, anchor: string): string | null {
  const floor = shiftDay(anchor, -YEARLESS_BACK_DAYS);
  const year = Number(anchor.slice(0, 4));
  for (const candidate of [year - 1, year, year + 1, year + 2]) {
    const found = realDay(candidate, month, day);
    if (found && found >= floor) return found;
  }
  return null;
}

type DateRead = { on: string; rest: string } | 'no_date' | 'bad_date';

/** A day from its parts as written, the year inferred when left out. */
function dayFrom(year: string | undefined, month: number, day: number, anchor: string) {
  return year ? realDay(Number(year), month, day) : withYear(month, day, anchor);
}

/** The date a line starts with and what follows it, or why there is none. */
function readDate(line: string, anchor: string): DateRead {
  const iso = ISO.exec(line);
  if (iso) {
    const on = realDay(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    return on ? { on, rest: line.slice(iso[0].length) } : 'bad_date';
  }
  const dayMonth = DAY_MONTH.exec(line);
  const dayMonthOf = dayMonth ? MONTHS[dayMonth[2]!.toLowerCase()] : undefined;
  if (dayMonth && dayMonthOf) {
    const on = dayFrom(dayMonth[3], dayMonthOf, Number(dayMonth[1]), anchor);
    return on ? { on, rest: line.slice(dayMonth[0].length) } : 'bad_date';
  }
  const monthDay = MONTH_DAY.exec(line);
  const monthDayOf = monthDay ? MONTHS[monthDay[1]!.toLowerCase()] : undefined;
  if (monthDay && monthDayOf) {
    const on = dayFrom(monthDay[3], monthDayOf, Number(monthDay[2]), anchor);
    return on ? { on, rest: line.slice(monthDay[0].length) } : 'bad_date';
  }
  return 'no_date';
}

/** As `readDate`, trying again past a weekday written first. */
function dateOf(line: string, anchor: string): DateRead {
  const first = readDate(line, anchor);
  if (first !== 'no_date') return first;
  const weekday = WEEKDAY.exec(line);
  return weekday ? readDate(line.slice(weekday[0].length), anchor) : first;
}

/** Text fit to keep: no control characters or hidden marks, trimmed. */
export function cleanSyllabusText(text: string): string {
  return withoutHiddenMarks(text.replace(CONTROL, '')).trim();
}

type Reading = {
  items: SyllabusItem[];
  problems: SyllabusProblem[];
  titles: Set<string>;
  checkinDays: Set<string>;
  anchor: string;
};

/** One line's item, or the problem with it; null for a line that holds nothing. */
function itemOf(raw: string, line: number, anchor: string): SyllabusItem | SyllabusProblem | null {
  if ([...raw].length > SYLLABUS_LINE_MAX) return { line, problem: 'line_too_long' };
  const text = cleanSyllabusText(raw);
  if (text.length === 0 || text.startsWith('#')) return null;
  const date = dateOf(text, anchor);
  if (typeof date === 'string') return { line, problem: date };
  const title = date.rest.replace(SEPARATOR, '').trim();
  if (title.length === 0) return { line, problem: 'no_title' };
  if ([...title].length > SYLLABUS_TITLE_MAX) return { line, problem: 'title_too_long' };
  return { line, on: date.on, kind: CHECK_IN.test(title) ? 'checkin' : 'milestone', title };
}

/** The problem an item makes beside the ones before it, if any. */
function clash(state: Reading, item: SyllabusItem): SyllabusProblem | null {
  if (item.kind === 'milestone' && state.titles.has(milestoneMatchKey(item.title))) {
    return { line: item.line, problem: 'same_title' };
  }
  if (item.kind === 'milestone' && state.titles.size >= MILESTONES_PER_BOARD) {
    return { line: item.line, problem: 'too_many_milestones' };
  }
  if (item.kind === 'checkin' && state.checkinDays.has(item.on)) {
    return { line: item.line, problem: 'same_day' };
  }
  return null;
}

function keep(state: Reading, item: SyllabusItem) {
  state.items.push(item);
  if (item.kind === 'milestone') state.titles.add(milestoneMatchKey(item.title));
  else state.checkinDays.add(item.on);
}

/**
 * Read a pasted schedule. `today` (a calendar day) places dates written
 * without a year. Items come back in date order, each with its line.
 */
export function parseSyllabus(text: string, today: string): ParsedSyllabus {
  if (text.length > SYLLABUS_TEXT_MAX) {
    return { items: [], problems: [{ line: 1, problem: 'too_long' }] };
  }
  const state: Reading = {
    items: [],
    problems: [],
    titles: new Set(),
    checkinDays: new Set(),
    anchor: today,
  };
  for (const [index, raw] of text.split(/\r\n|\r|\n/).entries()) {
    const line = index + 1;
    if (state.problems.length >= SYLLABUS_PROBLEMS_MAX) {
      state.problems.push({ line, problem: 'too_many_problems' });
      break;
    }
    const read = itemOf(raw, line, state.anchor);
    if (!read) continue;
    if ('problem' in read) {
      state.problems.push(read);
      continue;
    }
    state.anchor = read.on;
    if (state.items.length >= SYLLABUS_ITEMS_MAX) {
      state.problems.push({ line, problem: 'too_many_items' });
      break;
    }
    const problem = clash(state, read);
    if (problem) state.problems.push(problem);
    else keep(state, read);
  }
  const items = [...state.items].sort((a, b) => a.on.localeCompare(b.on) || a.line - b.line);
  return { items, problems: state.problems };
}

/**
 * Check in rounds as the existing schedule can hold them: a team's rounds
 * open every few weeks on one weekday, from a first day (`checkins.ts`),
 * not on a list of days. `exact` says whether that rhythm lands on every
 * date given; when the dates are uneven it is the nearest rhythm, and one
 * date alone keeps the usual four weeks after it.
 */
export type CheckinPlan = { since: string; weekday: number; everyWeeks: number; exact: boolean };

const DAY_MS = 86_400_000;
const DAYS_IN_WEEK = 7;

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

const clampWeeks = (weeks: number) =>
  Math.min(CHECKIN_EVERY_WEEKS_MAX, Math.max(CHECKIN_EVERY_WEEKS_MIN, weeks));

/** The rhythm for a schedule's check in days, or null when it has none. */
export function checkinPlanOf(days: readonly string[]): CheckinPlan | null {
  const sorted = [...new Set(days)].sort();
  const since = sorted[0];
  if (!since) return null;
  const gaps = sorted.slice(1).map((day, at) => daysBetween(sorted[at]!, day));
  const first = gaps[0];
  const even =
    first !== undefined &&
    first % DAYS_IN_WEEK === 0 &&
    gaps.every((gap) => gap === first) &&
    clampWeeks(first / DAYS_IN_WEEK) === first / DAYS_IN_WEEK;
  const everyWeeks = even
    ? first / DAYS_IN_WEEK
    : gaps.length === 0
      ? CHECKIN_EVERY_WEEKS_DEFAULT
      : clampWeeks(Math.round(median(gaps) / DAYS_IN_WEEK));
  return { since, weekday: weekdayOfDay(since), everyWeeks, exact: even };
}

/** What adding a schedule does to one of its milestones on a board. */
export const SCHEDULE_CHANGES = ['new', 'moves', 'same'] as const;
export type ScheduleChange = {
  title: string;
  on: string;
  change: (typeof SCHEDULE_CHANGES)[number];
  /** For one that moves: the day the board has now, or null for none. */
  from: string | null;
};

/** A milestone's name as it is matched: by its words, whatever their case. */
export const milestoneMatchKey = (name: string) => name.trim().toLowerCase();

/**
 * What adding a schedule's milestones to a board would do: a milestone of
 * the same name (whatever its case) is moved to the schedule's day, or
 * left as it is when it is on that day already; any other is new. Nothing
 * on the board is ever removed.
 */
export function scheduleChanges(
  items: readonly { kind: SyllabusKind; title: string; on: string }[],
  board: readonly { name: string; targetOn: string | null }[],
): ScheduleChange[] {
  const onBoard = new Map(board.map((row) => [milestoneMatchKey(row.name), row.targetOn]));
  return items
    .filter((item) => item.kind === 'milestone')
    .map((item): ScheduleChange => {
      const key = milestoneMatchKey(item.title);
      if (!onBoard.has(key)) return { title: item.title, on: item.on, change: 'new', from: null };
      const now = onBoard.get(key) ?? null;
      return now === item.on
        ? { title: item.title, on: item.on, change: 'same', from: null }
        : { title: item.title, on: item.on, change: 'moves', from: now };
    });
}
