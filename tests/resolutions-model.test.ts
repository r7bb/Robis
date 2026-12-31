import { describe, expect, test } from 'bun:test';
import {
  closingInRange,
  RESOLUTION_OPEN_MAX_MS,
  type ResolutionAnswer,
  type ResolutionSeatAnswer,
  remindsBeforeClosing,
  resolutionClosingKey,
  resolutionOutcome,
  resolutionResultLine,
  resolutionStateAtClose,
} from '@robis/shared';

/**
 * The count a written resolution is settled by: unanimous (every seat
 * that has not declared an interest agrees; an abstention fails it) or a
 * majority of all the seats fixed on it, not only those who answered.
 */

/** Seats from a short spelling: a agree, d disagree, s abstain, x declared, . waiting. */
function seats(spelled: string): ResolutionSeatAnswer[] {
  const answers: Record<string, ResolutionAnswer> = { a: 'agree', d: 'disagree', s: 'abstain' };
  return [...spelled].map((mark) => ({ answer: answers[mark] ?? null, declared: mark === 'x' }));
}

describe('a unanimous resolution', () => {
  test.each([
    ['aaa', 'passed'],
    ['aa.', 'open'],
    ['...', 'open'],
    ['d..', 'failed'],
    ['aad', 'failed'],
    ['s..', 'failed'],
    ['aax', 'passed'],
    ['ax.', 'open'],
    ['xxx', 'failed'],
    ['a', 'passed'],
  ])('%s is %s', (spelled, outcome) => {
    expect(resolutionOutcome('unanimous', seats(spelled)).outcome).toBe(outcome as never);
  });

  test('needs every seat that has not declared an interest', () => {
    expect(resolutionOutcome('unanimous', seats('ax.x')).counts).toEqual({
      seats: 4,
      agree: 1,
      disagree: 0,
      abstain: 0,
      declared: 2,
      waiting: 1,
      needed: 2,
    });
  });
});

describe('a majority resolution', () => {
  test.each([
    ['aa.', 'passed'],
    ['a..', 'open'],
    ['ad.', 'open'],
    ['dd.', 'failed'],
    ['ds.', 'failed'],
    ['aa..', 'open'],
    ['aaa.', 'passed'],
    ['aa.d', 'open'],
    ['aadd', 'failed'],
    ['ax.', 'open'],
    ['xx.', 'failed'],
    ['aaxxx', 'failed'],
  ])('%s is %s', (spelled, outcome) => {
    expect(resolutionOutcome('majority', seats(spelled)).outcome).toBe(outcome as never);
  });

  test('is counted of all the seats fixed on it, not only those who answered', () => {
    const { counts } = resolutionOutcome('majority', seats('a....'));
    expect(counts).toMatchObject({ seats: 5, agree: 1, waiting: 4, needed: 3 });
  });
});

describe('at the closing time', () => {
  test.each([
    ['unanimous', 'aa.', 'lapsed'],
    ['unanimous', 'd..', 'failed'],
    ['majority', 'a..', 'lapsed'],
    ['majority', 'aa.', 'passed'],
    ['majority', '...', 'lapsed'],
  ] as const)('%s with %s settles as %s', (rule, spelled, state) => {
    expect(resolutionStateAtClose(rule, seats(spelled))).toBe(state);
  });
});

describe('the closing time', () => {
  const now = new Date('2027-01-10T12:00:00Z');
  const at = (ms: number) => new Date(now.getTime() + ms);

  test('is an hour to 30 days ahead, with a minute of slack for the form', () => {
    expect(closingInRange(at(3_600_000), now)).toBe(true);
    expect(closingInRange(at(3_570_000), now)).toBe(true);
    expect(closingInRange(at(30 * 60_000), now)).toBe(false);
    expect(closingInRange(at(RESOLUTION_OPEN_MAX_MS), now)).toBe(true);
    expect(closingInRange(at(RESOLUTION_OPEN_MAX_MS + 1), now)).toBe(false);
    expect(closingInRange(at(-1), now)).toBe(false);
  });
});

describe('the line a decision made from one carries', () => {
  test('says how it passed and the count, in either language', () => {
    const { counts } = resolutionOutcome('unanimous', seats('aax'));
    expect(resolutionResultLine('unanimous', counts, 'en')).toBe(
      'Written resolution passed unanimously, without a meeting: 2 agree, 0 disagree, 0 abstaining of 3 seats, 1 declaring an interest.',
    );
    expect(resolutionResultLine('unanimous', counts, 'es')).toContain('por unanimidad');
  });
});

describe('the reminder a day before closing', () => {
  const HOUR = 3_600_000;
  const now = new Date('2027-03-10T12:00:00Z');
  const at = (hours: number) => new Date(now.getTime() + hours * HOUR);

  test.each([
    ['opened a week ago, closing in 23 hours', -168, 23, true],
    ['closing in exactly a day', -168, 24, true],
    ['closing in a day and a minute', -168, 24 + 1 / 60, false],
    ['closing in a minute', -168, 1 / 60, true],
    ['at its closing time', -168, 0, false],
    ['past its closing time', -168, -1, false],
    ['opened 23 hours before it closes', -1, 22, false],
    ['opened exactly a day before it closes', -1, 23, false],
    ['opened a day and an hour before it closes', -2, 23, true],
  ])('%s: %p', (_said, openedHours, closesHours, reminded) => {
    const resolution = { createdAt: at(openedHours), closesAt: at(closesHours) };
    expect(remindsBeforeClosing(resolution, now)).toBe(reminded);
  });

  test('is kept once for each resolution', () => {
    expect(resolutionClosingKey('r-1')).toBe('resolution:r-1:resolution_closing');
    expect(resolutionClosingKey('r-2')).not.toBe(resolutionClosingKey('r-1'));
  });
});
