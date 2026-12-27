import { describe, expect, test } from 'bun:test';
import {
  AGENT_WITHHELD,
  agentCan,
  CONTRIBUTION_MIN_COUNT,
  COURSE_CHECKIN_WEEKS,
  COURSE_CONSENT_VERSION,
  can,
  courseQuestionOpen,
  hasAgreedToCourse,
  mayObserve,
  OBSERVER_MIN_AGREED,
  OBSERVER_MIN_ANSWERED,
  OBSERVER_MIN_RATERS,
  observedCount,
  observedRound,
  observerPeriod,
  ROLES,
  weekdayOfDay,
} from '@robis/shared';
import {
  type CourseState,
  mineLine,
  observedWords,
  shouldAsk,
  splitTeam,
} from '@robis/web/features/course/course-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';

/**
 * Course mode and the observer (D5), without a database: who may observe,
 * when an answer counts, what an observer's counts say, and the words.
 */

describe('who observes', () => {
  test('only a guest whose seat is marked, and never an agent', () => {
    expect(mayObserve({ role: 'GUEST', observer: true, agent: false })).toBe(true);
    expect(mayObserve({ role: 'GUEST', observer: false, agent: false })).toBe(false);
    expect(mayObserve({ role: 'GUEST', observer: true, agent: true })).toBe(false);
    for (const role of ['MEMBER', 'ADMIN', 'OWNER'] as const) {
      expect(mayObserve({ role, observer: true, agent: false })).toBe(false);
    }
  });

  test('observer:read is in no role, and agents are refused it whatever their role', () => {
    for (const role of ROLES) {
      expect(can(role, 'observer:read')).toBe(false);
      expect(agentCan(role, 'observer:read')).toBe(false);
    }
    expect(AGENT_WITHHELD).toContain('observer:read');
  });
});

describe('an answer', () => {
  test('counts as yes only to the words as they read now', () => {
    expect(hasAgreedToCourse({ answer: 'yes', version: COURSE_CONSENT_VERSION })).toBe(true);
    expect(hasAgreedToCourse({ answer: 'no', version: COURSE_CONSENT_VERSION })).toBe(false);
    expect(hasAgreedToCourse({ answer: 'yes', version: '2000-01-01' })).toBe(false);
    expect(hasAgreedToCourse(null)).toBe(false);
  });

  test('an answer to older words, or none, asks again; a no to these words does not', () => {
    expect(courseQuestionOpen(null)).toBe(true);
    expect(courseQuestionOpen({ answer: 'yes', version: '2000-01-01' })).toBe(true);
    expect(courseQuestionOpen({ answer: 'no', version: COURSE_CONSENT_VERSION })).toBe(false);
  });

  test('course mode opens check ins every 4 weeks', () => {
    expect(COURSE_CHECKIN_WEEKS).toBe(4);
  });
});

describe('what the observer’s counts say', () => {
  test('the ten rule: no figure below ten, and none reads the same as nine', () => {
    const under = { count: null, fewerThanTen: true };
    expect(observedCount(0)).toEqual(under);
    expect(observedCount(1)).toEqual(under);
    expect(observedCount(CONTRIBUTION_MIN_COUNT - 1)).toEqual(under);
    expect(observedCount(CONTRIBUTION_MIN_COUNT)).toEqual({ count: 10, fewerThanTen: false });
    expect(observedWords(observedCount(0))).toEqual(observedWords(observedCount(9)));
    expect(observedWords(observedCount(0))).toEqual({ kind: 'under' });
    expect(observedWords(observedCount(12))).toEqual({ kind: 'count', count: 12 });
  });

  test('a record is read in whole weeks, Monday to Sunday, one at least', () => {
    // 2026-12-23 is a Wednesday.
    expect(observerPeriod('2026-12-23', '2026-12-23', 366)).toEqual({
      from: '2026-12-21',
      to: '2026-12-27',
    });
    // Two windows a day apart widen to the same weeks.
    expect(observerPeriod('2026-12-01', '2026-12-23', 366)).toEqual(
      observerPeriod('2026-12-02', '2026-12-22', 366),
    );
    // A Monday to a Sunday is kept as it is.
    expect(observerPeriod('2026-11-30', '2026-12-13', 366)).toEqual({
      from: '2026-11-30',
      to: '2026-12-13',
    });
    // Widened past the most, whole weeks go from the start.
    const year = observerPeriod('2025-12-24', '2026-12-23', 366);
    expect(year).toEqual({ from: '2025-12-29', to: '2026-12-27' });
    expect(weekdayOfDay(year.from)).toBe(1);
    expect(weekdayOfDay(year.to)).toBe(0);
  });

  test('a round’s numbers only above all three floors, and never more answers than people', () => {
    expect([OBSERVER_MIN_AGREED, OBSERVER_MIN_ANSWERED, OBSERVER_MIN_RATERS]).toEqual([5, 3, 3]);
    const counts = { yes: 4, partly: 1, no: 1 };
    const hidden = (agreed: number) => ({
      agreed,
      tooFewToShow: true as const,
      answered: null,
      ratings: null,
    });
    // Each floor alone holds the numbers back.
    expect(observedRound({ agreed: 4, answered: 4, raters: 4, counts })).toEqual(hidden(4));
    expect(observedRound({ agreed: 5, answered: 2, raters: 3, counts })).toEqual(hidden(5));
    expect(observedRound({ agreed: 5, answered: 5, raters: 2, counts })).toEqual(hidden(5));
    expect(observedRound({ agreed: 5, answered: 3, raters: 3, counts })).toEqual({
      agreed: 5,
      tooFewToShow: false,
      answered: 3,
      ratings: counts,
    });
    expect(observedRound({ agreed: 5, answered: 9, raters: 5, counts }).answered).toBe(5);
    // A copy: changing what was passed in never changes what was answered.
    const shown = observedRound({ agreed: 6, answered: 6, raters: 6, counts });
    counts.yes = 99;
    expect(shown.ratings?.yes).toBe(4);
  });
});

const state = (
  overrides: Omit<Partial<CourseState>, 'me'> & { me?: Partial<CourseState['me']> } = {},
): CourseState => ({
  on: true,
  version: COURSE_CONSENT_VERSION,
  checkinsOn: true,
  charterDocumentId: null,
  mayConfigure: false,
  people: [],
  observers: [],
  guests: [],
  ...overrides,
  me: { asked: true, observer: false, answer: null, answeredAt: null, ...overrides.me },
});

describe('on screen', () => {
  test('a member is asked while course mode is on and they have not answered', () => {
    expect(shouldAsk(state({}))).toBe(true);
    expect(shouldAsk(state({ me: { answer: 'no' } }))).toBe(false);
    expect(shouldAsk(state({ me: { answer: 'yes' } }))).toBe(false);
    expect(shouldAsk(state({ on: false }))).toBe(false);
    expect(shouldAsk(state({ me: { asked: false } }))).toBe(false);
    expect(shouldAsk(undefined)).toBe(false);
  });

  test('their own line, and the team split into agreed and not yet', () => {
    expect(mineLine(state({ me: { answer: 'yes' } }))).toBe('course.mine.agreed');
    expect(mineLine(state({ me: { answer: 'no' } }))).toBe('course.mine.declined');
    expect(mineLine(state({}))).toBe('course.mine.none');
    const { agreed, notYet } = splitTeam([
      { userId: 'a', name: 'Ada', standing: 'agreed' },
      { userId: 'b', name: 'Ben', standing: 'not_yet' },
    ]);
    expect(agreed.map((p) => p.name)).toEqual(['Ada']);
    expect(notYet.map((p) => p.name)).toEqual(['Ben']);
  });

  test('the activity says what the observer looked at, in English and Spanish', () => {
    const record = { view: 'record', username: 'ada', from: '2026-11-01', to: '2026-11-30' };
    expect(describeEvent('observer.viewed', record)).toBe(
      'as observer, looked at the contribution record of @ada, 2026-11-01 to 2026-11-30',
    );
    expect(describeEvent('observer.viewed', { view: 'checkins' })).toBe(
      'as observer, looked at the team’s check in counts',
    );
    expect(describeEvent('observer.viewed', { view: 'decisions' }, 'es')).toBe(
      'como observador, consultó las decisiones',
    );
    expect(describeEvent('workspace.course_mode', { enabled: true })).toBe('turned course mode on');
    expect(describeEvent('course.observer_set', { observer: true, username: 'oscar' })).toBe(
      'made @oscar the course’s observer',
    );
  });

  test('every course and observer word is in both languages, without dashes', () => {
    const keys = Object.keys(en).filter(
      (key) => key.startsWith('course.') || key.startsWith('observer.'),
    );
    expect(keys.length).toBeGreaterThan(40);
    for (const key of keys) {
      expect(Object.hasOwn(es, key)).toBe(true);
      const words = `${en[key as keyof typeof en]} ${es[key as keyof typeof es]}`;
      expect(words).not.toMatch(/[–—]/);
    }
  });
});
