import { shiftDay } from './auto-cycles.ts';
import { CHECKIN_EVERY_WEEKS_DEFAULT, CHECKIN_MIN_RATERS, type CheckinCounts } from './checkins.ts';
import { COURSE_CONSENT_VERSION, type CourseAnswer } from './consent.ts';
import { CONTRIBUTION_MIN_COUNT, periodDays } from './contribution.ts';
import { weekStartOf } from './triage-rota.ts';

const DAYS_IN_WEEK = 7;

/**
 * Course mode and the observer (D5): one setting, "This team is for a
 * course", that turns on the charter prompt, check ins, contribution
 * records and an observer together. The observer is a guest an admin
 * chose (an instructor, say) who reads, for the members who said yes, their
 * contribution records as counts, the check ins as counts for the team as
 * a whole, and the decisions. Never a rating, never who rated whom, never
 * a note. Members who have not said yes are listed only as "not yet
 * agreed". No React and no database here, so the rules are tested alone.
 */

/** How often check ins open when course mode turns them on, if they were off. */
export const COURSE_CHECKIN_WEEKS = CHECKIN_EVERY_WEEKS_DEFAULT;

/** What an observer looked at, as each read is written to the audit trail. */
export const OBSERVER_VIEWS = ['overview', 'record', 'checkins', 'decisions'] as const;
export type ObserverView = (typeof OBSERVER_VIEWS)[number];

/** A member's answer as kept: which, and to which words. */
export type StoredCourseAnswer = { answer: CourseAnswer; version: string };

/**
 * Whether a member has said yes to course mode as it reads now. An answer
 * to older words counts as none, so they are asked again.
 */
export function hasAgreedToCourse(stored: StoredCourseAnswer | null | undefined): boolean {
  return stored?.answer === 'yes' && stored.version === COURSE_CONSENT_VERSION;
}

/** Whether a member still has to be asked: no answer to the words as they read now. */
export function courseQuestionOpen(stored: StoredCourseAnswer | null | undefined): boolean {
  return stored?.version !== COURSE_CONSENT_VERSION;
}

/**
 * One category of a record as an observer sees it: the ten rule kept, so
 * below ten events there is no figure and no list (the events name things a
 * guest may not read). None and nine read the same: fewer than ten, with no
 * word of whether there were any.
 */
export type ObservedCount = { count: number | null; fewerThanTen: boolean };

export function observedCount(events: number): ObservedCount {
  return events >= CONTRIBUTION_MIN_COUNT
    ? { count: events, fewerThanTen: false }
    : { count: null, fewerThanTen: true };
}

/**
 * The period an observer reads: whole weeks, Monday to Sunday by UTC, the
 * week `from` falls in to the week `to` falls in, so one week at least.
 * With a choice of single days, two periods a day apart would give that
 * day's count, under ten or not. A period the snapping took past
 * `maxDays` loses whole weeks from its start until it fits.
 */
export function observerPeriod(
  from: string,
  to: string,
  maxDays: number,
): { from: string; to: string } {
  const end = shiftDay(weekStartOf(to), DAYS_IN_WEEK - 1);
  let start = weekStartOf(from);
  while (periodDays(start, end) > maxDays) start = shiftDay(start, DAYS_IN_WEEK);
  return { from: start, to: end };
}

/**
 * A round's numbers are shown only from these floors, all three: with a
 * smaller team, or fewer answers or raters, the counts could say who
 * answered what. Below them the round shows its dates and nothing else.
 */
export const OBSERVER_MIN_AGREED = 5;
export const OBSERVER_MIN_ANSWERED = 3;
export const OBSERVER_MIN_RATERS = CHECKIN_MIN_RATERS;

/** One check in round as an observer sees it: the team's counts, never one person's. */
export type ObservedRound =
  | {
      /** People in the team who said yes, when the round is read. */
      agreed: number;
      tooFewToShow: false;
      /** Of those, how many answered the round. */
      answered: number;
      /** Every rating given between people who said yes, added up for the whole team. */
      ratings: CheckinCounts;
    }
  | { agreed: number; tooFewToShow: true; answered: null; ratings: null };

export function observedRound(input: {
  agreed: number;
  answered: number;
  raters: number;
  counts: CheckinCounts;
}): ObservedRound {
  const answered = Math.min(input.answered, input.agreed);
  const enough =
    input.agreed >= OBSERVER_MIN_AGREED &&
    answered >= OBSERVER_MIN_ANSWERED &&
    input.raters >= OBSERVER_MIN_RATERS;
  if (!enough) return { agreed: input.agreed, tooFewToShow: true, answered: null, ratings: null };
  return { agreed: input.agreed, tooFewToShow: false, answered, ratings: { ...input.counts } };
}
