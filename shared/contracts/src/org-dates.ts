/**
 * The organization calendar (organization mode, O7), without a database:
 * dates every group forgets (reregistration, the involvement fair, budget
 * deadlines, elections) set once and repeated each year. A date belongs to
 * a seat, and lands on the Your day of whoever holds that seat on the
 * date, or to the whole workspace.
 *
 * A rule is one of three small kinds, kept small on purpose:
 * - `fixed`: a month and a day (15 March). 29 February falls on 28
 *   February in a year that has none.
 * - `weekday`: the first, second, third, fourth or last of a weekday in a
 *   month (the first Monday of September). Weekdays run 0 Sunday to 6
 *   Saturday, as on the rest of Robis's calendar.
 * - `workday`: the first or last working day, Monday to Friday, of a month
 *   (the last weekday of March). The workspace's own days off are not
 *   counted out: a rule reads the same in every workspace.
 *
 * Days are calendar days (`2027-03-15`), with no clock and no zone.
 */

export const ORG_DATE_RULE_KINDS = ['fixed', 'weekday', 'workday'] as const;
export type OrgDateRuleKind = (typeof ORG_DATE_RULE_KINDS)[number];

/** Which of a weekday in its month: first to fourth, or the last (-1). */
export const ORG_DATE_WEEKDAY_NTHS = [1, 2, 3, 4, -1] as const;
/** Which working day of its month: the first, or the last (-1). */
export const ORG_DATE_WORKDAY_NTHS = [1, -1] as const;

/** The longest a date's name may be. */
export const ORG_DATE_NAME_MAX = 120;
/** The longest its notes may be. */
export const ORG_DATE_NOTES_MAX = 1000;
/** The most days ahead a heads up may come: about two months. */
export const ORG_DATE_LEAD_DAYS_MAX = 60;
/** The most dates in use one workspace keeps: far more than any year holds. */
export const ORG_DATES_PER_WORKSPACE = 200;
/** The most dates one person's day lists, across every workspace. */
export const ORG_DATES_ON_A_DAY_MAX = 20;

export type OrgDateRule =
  | { kind: 'fixed'; month: number; day: number }
  | { kind: 'weekday'; month: number; weekday: number; nth: number }
  | { kind: 'workday'; month: number; nth: number };

const LAST = -1;
const SATURDAY = 6;
const SUNDAY = 0;
const DAYS_IN_WEEK = 7;
/** The longest February: a fixed date may name the 29th. */
const LEAP_FEBRUARY = 29;
const FEBRUARY = 2;

const pad = (n: number) => String(n).padStart(2, '0');
const dayOf = (year: number, month: number, date: number) =>
  `${String(year).padStart(4, '0')}-${pad(month)}-${pad(date)}`;

/** How many days a month has in a year: 28 or 29 for February. */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** The weekday of a date, 0 Sunday to 6 Saturday. */
function weekdayOf(year: number, month: number, date: number): number {
  return new Date(Date.UTC(year, month - 1, date)).getUTCDay();
}

const isWorkday = (weekday: number) => weekday !== SATURDAY && weekday !== SUNDAY;

/** Whether a whole number lies between two others, both included. */
const within = (n: number, low: number, high: number) =>
  Number.isInteger(n) && n >= low && n <= high;

/**
 * Whether a rule is whole: a month, and a day that month can have (29
 * February included), or a weekday and which of it, or the first or last
 * working day.
 */
export function isOrgDateRule(rule: OrgDateRule): boolean {
  if (!within(rule.month, 1, 12)) return false;
  switch (rule.kind) {
    case 'fixed': {
      const longest = rule.month === FEBRUARY ? LEAP_FEBRUARY : daysInMonth(2001, rule.month);
      return within(rule.day, 1, longest);
    }
    case 'weekday':
      return (
        within(rule.weekday, 0, SATURDAY) &&
        (ORG_DATE_WEEKDAY_NTHS as readonly number[]).includes(rule.nth)
      );
    case 'workday':
      return (ORG_DATE_WORKDAY_NTHS as readonly number[]).includes(rule.nth);
  }
}

/** The nth (or last) of a weekday in a month. */
function nthWeekday(year: number, month: number, weekday: number, nth: number): number {
  if (nth === LAST) {
    const last = daysInMonth(year, month);
    return last - ((weekdayOf(year, month, last) - weekday + DAYS_IN_WEEK) % DAYS_IN_WEEK);
  }
  const first = 1 + ((weekday - weekdayOf(year, month, 1) + DAYS_IN_WEEK) % DAYS_IN_WEEK);
  return first + (nth - 1) * DAYS_IN_WEEK;
}

/** The first (or last) Monday to Friday of a month. */
function edgeWorkday(year: number, month: number, nth: number): number {
  const last = daysInMonth(year, month);
  let date = nth === LAST ? last : 1;
  while (!isWorkday(weekdayOf(year, month, date))) date += nth === LAST ? -1 : 1;
  return date;
}

/** Where a rule falls in a year, as a calendar day. */
export function orgDateIn(rule: OrgDateRule, year: number): string {
  switch (rule.kind) {
    case 'fixed':
      return dayOf(year, rule.month, Math.min(rule.day, daysInMonth(year, rule.month)));
    case 'weekday':
      return dayOf(year, rule.month, nthWeekday(year, rule.month, rule.weekday, rule.nth));
    case 'workday':
      return dayOf(year, rule.month, edgeWorkday(year, rule.month, rule.nth));
  }
}

const yearOf = (day: string) => Number(day.slice(0, 4));

/** The next time a rule falls on or after `day`: this year's, or next year's once it has passed. */
export function nextOrgDate(rule: OrgDateRule, day: string): string {
  const thisYear = orgDateIn(rule, yearOf(day));
  return thisYear >= day ? thisYear : orgDateIn(rule, yearOf(day) + 1);
}

const DAY_MS = 86_400_000;

/** Whole days from one calendar day to a later one. */
function daysFrom(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/**
 * Whether a date is on someone's day `day`: on the date itself, or from
 * its lead time before it. Then when it falls and how many days away it
 * is (0 on the day); null otherwise.
 */
export function orgDateLanding(
  date: { rule: OrgDateRule; leadDays: number },
  day: string,
): { on: string; daysAway: number } | null {
  const on = nextOrgDate(date.rule, day);
  const daysAway = daysFrom(day, on);
  return daysAway <= date.leadDays ? { on, daysAway } : null;
}

/**
 * Every time a rule falls from `firstDay` to `lastDay`, both included: what
 * a week on the calendar shows.
 */
export function orgDatesBetween(rule: OrgDateRule, firstDay: string, lastDay: string): string[] {
  const found: string[] = [];
  for (let year = yearOf(firstDay); year <= yearOf(lastDay); year++) {
    const on = orgDateIn(rule, year);
    if (on >= firstDay && on <= lastDay) found.push(on);
  }
  return found;
}

/** A rule as the database holds it: a kind, a month, and the fields the kind uses. */
export type OrgDateRuleRow = {
  ruleKind: OrgDateRuleKind;
  month: number;
  day: number | null;
  weekday: number | null;
  nth: number | null;
};

/** A stored row's rule. */
export function ruleOfRow(row: OrgDateRuleRow): OrgDateRule {
  switch (row.ruleKind) {
    case 'fixed':
      return { kind: 'fixed', month: row.month, day: row.day ?? 1 };
    case 'weekday':
      return { kind: 'weekday', month: row.month, weekday: row.weekday ?? 1, nth: row.nth ?? 1 };
    case 'workday':
      return { kind: 'workday', month: row.month, nth: row.nth ?? 1 };
  }
}

/** A rule as the database holds it, the fields its kind does not use left empty. */
export function rowOfRule(rule: OrgDateRule): OrgDateRuleRow {
  return {
    ruleKind: rule.kind,
    month: rule.month,
    day: rule.kind === 'fixed' ? rule.day : null,
    weekday: rule.kind === 'weekday' ? rule.weekday : null,
    nth: rule.kind === 'fixed' ? null : rule.nth,
  };
}
