import { CHECKIN_EVERY_WEEKS_DEFAULT, CHECKIN_MIN_RATERS, type CheckinCounts } from './checkins.ts';
import { COURSE_CONSENT_VERSION, type CourseAnswer } from './consent.ts';
import { CONTRIBUTION_MIN_COUNT } from './contribution.ts';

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
 * below ten events there is no figure, and no list either (the events name
 * things a guest may not read). `any` says whether there were some at all.
 */
export type ObservedCount = { count: number | null; any: boolean };

export function observedCount(events: number): ObservedCount {
  return { count: events >= CONTRIBUTION_MIN_COUNT ? events : null, any: events > 0 };
}

/** One check in round as an observer sees it: the team's counts, never one person's. */
export type ObservedRound = {
  /** People in the team who said yes, when the round is read. */
  agreed: number;
  /** Of those, how many answered the round. */
  answered: number;
  /**
   * Every rating given between people who said yes, added up for the whole
   * team; null until at least `CHECKIN_MIN_RATERS` of them rated, as with
   * fewer the counts could say who gave which.
   */
  ratings: CheckinCounts | null;
};

export function observedRound(input: {
  agreed: number;
  answered: number;
  raters: number;
  counts: CheckinCounts;
}): ObservedRound {
  return {
    agreed: input.agreed,
    answered: Math.min(input.answered, input.agreed),
    ratings: input.raters >= CHECKIN_MIN_RATERS ? { ...input.counts } : null,
  };
}
