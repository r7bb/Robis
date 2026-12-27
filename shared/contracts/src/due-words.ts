/**
 * A due day in plain words, as typed at the end of a new issue's title:
 * "today", "fri", "next week", "in 3 days", "dec 30", "30/12", each with an
 * optional time ("fri 5pm"), and in Spanish too when the person reads
 * Robis in Spanish ("mañana", "el viernes", "30 de diciembre").
 *
 * An issue keeps a day, not a moment, so a time is read only to be set
 * aside. `parseWhen` (when.ts) reads moments for snoozes and reminders and
 * does not fit here: it takes a bare number as a clock time ("bug 3"),
 * keeps within ninety days, and has no calendar dates. Anything not
 * clearly a day is null, so a title is never cut short by a guess.
 */

/** How the person writes dates: Spanish words or not, day before month or not, and the day a week starts (0 Sunday, 1 Monday). */
export type DueReading = { spanish: boolean; dayFirst: boolean; weekStart: number };

export const DUE_READING_DEFAULT: DueReading = { spanish: false, dayFirst: true, weekStart: 1 };

const DAYS_IN_WEEK = 7;
const YEAR_MIN = 2000;
const YEAR_MAX = 2999;
/** The most days or weeks "in N days" may say. */
const SPAN_MAX = 999;
const HOURS_IN_DAY = 24;
const MINUTES_IN_HOUR = 60;
const HALF_DAY = 12;

/** A local calendar day, as a due day is kept: "2026-11-27". */
export function dayOf(when: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}`;
}

/** Lower case, accents dropped, spaces single, end punctuation off. */
function plain(words: string): string {
  return words
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.,;:!?]+$/, '');
}

const EN_WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const ES_WEEKDAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
/** Shortest a weekday may be typed: "fri", "vie". */
const WEEKDAY_MIN = 3;
const EN_MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];
const ES_MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
/** Shortest a month may be typed: "dec", "dic". */
const MONTH_MIN = 3;

/** The index of a word in `names`, typed whole or as its first letters (at least `min`); -1 if none. */
function named(word: string, names: readonly string[], min: number): number {
  if (word.length < min) return -1;
  return names.findIndex((name) => name.startsWith(word));
}

/** "Thurs" and "sept" are spelt so too; "tues" starts "tuesday" already. */
const ALIASES: Record<string, string> = {
  thur: 'thu',
  thurs: 'thu',
  sept: 'sep',
  setiembre: 'sep',
};

function weekdayIndex(word: string, spanish: boolean): number {
  const typed = ALIASES[word] ?? word;
  const english = named(typed, EN_WEEKDAYS, WEEKDAY_MIN);
  if (english >= 0 || !spanish) return english;
  return named(typed, ES_WEEKDAYS, WEEKDAY_MIN);
}

function monthIndex(word: string, spanish: boolean): number {
  const typed = ALIASES[word] ?? word;
  const english = named(typed, EN_MONTHS, MONTH_MIN);
  if (english >= 0 || !spanish) return english;
  return named(typed, ES_MONTHS, MONTH_MIN);
}

/** A clock time is whole: hours and minutes in range, twelve at most with am or pm. */
function isClock(hour: number, minute: number, half: boolean): boolean {
  if (minute >= MINUTES_IN_HOUR) return false;
  return half ? hour >= 1 && hour <= HALF_DAY : hour < HOURS_IN_DAY;
}

/**
 * A time at the end of the words, by its hour and minute groups; `half`
 * when it says am or pm. Spanish first, so "a las 17:00" goes whole.
 */
const TIMES: readonly { pattern: RegExp; spanish: boolean; half?: true }[] = [
  { pattern: /\s+(?:a las?\s+)?(\d{1,2})(?::(\d{2}))?\s*h$/, spanish: true },
  { pattern: /\s+a las?\s+(\d{1,2})(?::(\d{2}))?$/, spanish: true },
  { pattern: /\s+(?:a las?\s+|al?\s+)?(?:mediodia|medianoche)$/, spanish: true },
  { pattern: /\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(?:am|pm)$/, spanish: false, half: true },
  { pattern: /\s+(?:at\s+)?(\d{1,2}):(\d{2})$/, spanish: false },
  { pattern: /\s+at\s+(\d{1,2})$/, spanish: false },
  { pattern: /\s+(?:at\s+)?(?:noon|midnight)$/, spanish: false },
];

/** The words without a time at their end; null when the time there is not one ("fri 25:00"). */
function withoutTime(words: string, spanish: boolean): string | null {
  for (const time of TIMES) {
    if (time.spanish && !spanish) continue;
    const match = time.pattern.exec(words);
    if (!match) continue;
    const whole = isClock(Number(match[1] ?? 0), Number(match[2] ?? 0), time.half === true);
    return whole ? words.slice(0, match.index) : null;
  }
  return words;
}

/** Words that lead into a day and are taken with it: "Call Ana by fri" is called "Call Ana". */
const LEAD_EN = /^(?:due (?:on |by )?|on |by )/;
const LEAD_ES = /^(?:para (?:el )?|el )/;

/** Midnight at the start of `now`'s day, `ahead` days on. */
function dayAhead(now: Date, ahead: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
}

const RELATIVE_EN: Record<string, number> = { today: 0, tomorrow: 1 };
const RELATIVE_ES: Record<string, number> = { hoy: 0, manana: 1, 'pasado manana': 2 };
const NEXT_WEEK_EN = /^next week$/;
const NEXT_WEEK_ES = /^(?:la )?(?:semana que viene|proxima semana)$/;
const SPAN_EN = /^in (a|an|\d{1,3}) (days?|weeks?)$/;
const SPAN_ES = /^en (un|una|\d{1,3}) (dias?|semanas?)$/;
const WEEKDAY_EN = /^(?:(?:next|this) )?([a-z]+)$/;
const WEEKDAY_ES = /^(?:(?:el )?proximo |este )?([a-z]+)$/;

/** Today, tomorrow and the like, the next week, or a span of days or weeks. */
function relativeDay(words: string, now: Date, reading: DueReading): Date | null {
  const offset = RELATIVE_EN[words] ?? (reading.spanish ? RELATIVE_ES[words] : undefined);
  if (offset !== undefined) return dayAhead(now, offset);
  if (NEXT_WEEK_EN.test(words) || (reading.spanish && NEXT_WEEK_ES.test(words))) {
    const ahead = (reading.weekStart - now.getDay() + DAYS_IN_WEEK) % DAYS_IN_WEEK || DAYS_IN_WEEK;
    return dayAhead(now, ahead);
  }
  const span = SPAN_EN.exec(words) ?? (reading.spanish ? SPAN_ES.exec(words) : null);
  if (!span) return null;
  const count = /^\d/.test(span[1]!) ? Number(span[1]) : 1;
  const days = count * (/^(week|semana)/.test(span[2]!) ? DAYS_IN_WEEK : 1);
  return count >= 1 && count <= SPAN_MAX ? dayAhead(now, days) : null;
}

/** The next day of that name, a week on when it is today: "fri" on a Friday is the next one. */
function weekdayDay(words: string, now: Date, reading: DueReading): Date | null {
  const match = WEEKDAY_EN.exec(words) ?? (reading.spanish ? WEEKDAY_ES.exec(words) : null);
  if (!match) return null;
  const index = weekdayIndex(match[1]!, reading.spanish);
  if (index < 0) return null;
  return dayAhead(now, (index - now.getDay() + DAYS_IN_WEEK) % DAYS_IN_WEEK || DAYS_IN_WEEK);
}

/**
 * A real calendar day: in the year given, else this year, or next year
 * when that day has gone by. Null for a day no calendar has (30 February).
 */
function calendarDay(day: number, month: number, year: number | null, now: Date): Date | null {
  const fullYear = year !== null && year < 100 ? 2000 + year : year;
  const tryYear = (y: number) => {
    const when = new Date(y, month, day);
    return when.getMonth() === month && when.getDate() === day ? when : null;
  };
  if (fullYear !== null) {
    if (fullYear < YEAR_MIN || fullYear > YEAR_MAX) return null;
    return tryYear(fullYear);
  }
  const thisYear = tryYear(now.getFullYear());
  if (thisYear && thisYear >= dayAhead(now, 0)) return thisYear;
  return tryYear(now.getFullYear() + 1);
}

const ORDINAL = '(?:st|nd|rd|th)?';
const DAY_MONTH_EN = new RegExp(`^(\\d{1,2})${ORDINAL} (?:of )?([a-z]+)(?:,? (\\d{4}))?$`);
const MONTH_DAY_EN = new RegExp(`^([a-z]+) (\\d{1,2})${ORDINAL}(?:,? (\\d{4}))?$`);
const DAY_MONTH_ES = /^(\d{1,2}) (?:de )?([a-z]+)(?: (?:de )?(\d{4}))?$/;
const NUMERIC = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?$/;
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A month by name with its day: "dec 30", "30 dec", "30th of december", "30 de diciembre". */
function namedDate(words: string, now: Date, reading: DueReading): Date | null {
  const dayFirst = DAY_MONTH_EN.exec(words) ?? (reading.spanish ? DAY_MONTH_ES.exec(words) : null);
  const monthFirst = dayFirst ? null : MONTH_DAY_EN.exec(words);
  const [day, month, year] = dayFirst
    ? [dayFirst[1], dayFirst[2], dayFirst[3]]
    : monthFirst
      ? [monthFirst[2], monthFirst[1], monthFirst[3]]
      : [];
  if (!day || !month) return null;
  const index = monthIndex(month, reading.spanish);
  if (index < 0) return null;
  return calendarDay(Number(day), index, year ? Number(year) : null, now);
}

/**
 * "30/12", "12/30" or "2026-12-30". Day and month are read in the order the
 * person's dates are written, unless only the other order makes a date.
 */
function numericDate(words: string, now: Date, reading: DueReading): Date | null {
  const iso = ISO.exec(words);
  if (iso) return calendarDay(Number(iso[3]), Number(iso[2]) - 1, Number(iso[1]), now);
  const match = NUMERIC.exec(words);
  if (!match) return null;
  const [first, second] = [Number(match[1]), Number(match[2])];
  const year = match[3] ? Number(match[3]) : null;
  const dayFirst = reading.dayFirst ? second <= HALF_DAY || first > HALF_DAY : first > HALF_DAY;
  const [day, month] = dayFirst ? [first, second] : [second, first];
  if (month < 1 || month > HALF_DAY) return null;
  return calendarDay(day, month - 1, year, now);
}

/**
 * The day `words` name, as "2026-12-30", or null when they are not
 * plainly a day. Read on the clock of whoever types it.
 */
export function readDueDay(
  words: string,
  now: Date = new Date(),
  reading: DueReading = DUE_READING_DEFAULT,
): string | null {
  const timed = withoutTime(plain(words), reading.spanish);
  if (!timed) return null;
  const lead = reading.spanish ? (LEAD_EN.exec(timed) ?? LEAD_ES.exec(timed)) : LEAD_EN.exec(timed);
  const day = lead ? timed.slice(lead[0].length) : timed;
  if (!day) return null;
  const when =
    relativeDay(day, now, reading) ??
    weekdayDay(day, now, reading) ??
    namedDate(day, now, reading) ??
    numericDate(day, now, reading);
  return when ? dayOf(when) : null;
}
