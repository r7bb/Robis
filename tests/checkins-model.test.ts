import { describe, expect, test } from 'bun:test';
import {
  agentCan,
  CHECKIN_MIN_RATERS,
  type CheckinSchedule,
  countsMoved,
  dueRound,
  firstOpeningDay,
  isRoundOpen,
  isRoundOver,
  mayAnswerCheckin,
  nextOpeningDay,
  ratingsProblem,
  resultOf,
  roundWindow,
} from '@robis/shared';

/**
 * Team check ins (D1, D3): when rounds open and close on the workspace's
 * clock, read with a frozen clock, and what a person may see of the
 * ratings about them.
 */

const madrid: CheckinSchedule = {
  everyWeeks: 4,
  weekday: 1,
  timeZone: 'Europe/Madrid',
  // A Thursday: the first round opens on the Monday after.
  since: '2026-12-24',
};

const at = (iso: string) => new Date(iso);

describe('the schedule', () => {
  test('the first round opens on the chosen weekday, on or after the day they were turned on', () => {
    expect(firstOpeningDay('2026-12-24', 1)).toBe('2026-12-28');
    expect(firstOpeningDay('2026-12-28', 1)).toBe('2026-12-28');
    expect(firstOpeningDay('2026-12-28', 0)).toBe('2027-01-03');
  });

  test('a round opens at nine on the workspace’s clock and closes at the end of its fifth day', () => {
    const { opensAt, closesAt } = roundWindow('2026-12-28', 'Europe/Madrid');
    // Madrid is an hour ahead of UTC in winter.
    expect(opensAt.toISOString()).toBe('2026-12-28T08:00:00.000Z');
    expect(closesAt.toISOString()).toBe('2027-01-01T23:00:00.000Z');
  });

  test('nothing is due before nine there; from nine the round is due, until its end', () => {
    expect(dueRound(madrid, at('2026-12-28T07:59:00Z'))).toBeNull();
    expect(dueRound(madrid, at('2026-12-28T08:00:00Z'))).toEqual({
      opensOn: '2026-12-28',
      opensAt: at('2026-12-28T08:00:00Z'),
      closesAt: at('2027-01-01T23:00:00Z'),
    });
    expect(dueRound(madrid, at('2027-01-01T22:59:00Z'))?.opensOn).toBe('2026-12-28');
    expect(dueRound(madrid, at('2027-01-01T23:00:00Z'))).toBeNull();
  });

  test('the next round is every N weeks later, and none is due between', () => {
    expect(dueRound(madrid, at('2027-01-11T12:00:00Z'))).toBeNull();
    expect(dueRound(madrid, at('2027-01-25T08:30:00Z'))?.opensOn).toBe('2027-01-25');
    expect(dueRound({ ...madrid, everyWeeks: 1 }, at('2027-01-04T08:30:00Z'))?.opensOn).toBe(
      '2027-01-04',
    );
  });

  test('nothing is due before the first opening day', () => {
    expect(dueRound(madrid, at('2026-12-25T12:00:00Z'))).toBeNull();
  });

  test('nine stays nine when the clocks change', () => {
    const newYork: CheckinSchedule = {
      everyWeeks: 1,
      weekday: 1,
      timeZone: 'America/New_York',
      since: '2027-03-01',
    };
    // Before the clocks go forward (14 March 2027): five hours behind UTC; after: four.
    expect(dueRound(newYork, at('2027-03-08T14:00:00Z'))?.opensAt.toISOString()).toBe(
      '2027-03-08T14:00:00.000Z',
    );
    expect(dueRound(newYork, at('2027-03-15T13:00:00Z'))?.opensAt.toISOString()).toBe(
      '2027-03-15T13:00:00.000Z',
    );
    expect(dueRound(newYork, at('2027-03-15T12:59:00Z'))).toBeNull();
  });

  test('a zone Robis does not know is read as UTC', () => {
    const odd = { ...madrid, timeZone: 'Not/AZone' };
    expect(dueRound(odd, at('2026-12-28T09:00:00Z'))?.opensAt.toISOString()).toBe(
      '2026-12-28T09:00:00.000Z',
    );
  });

  test('the next opening day: the first, today’s before nine, then the one after', () => {
    expect(nextOpeningDay(madrid, at('2026-12-24T12:00:00Z'))).toBe('2026-12-28');
    expect(nextOpeningDay(madrid, at('2026-12-28T07:00:00Z'))).toBe('2026-12-28');
    expect(nextOpeningDay(madrid, at('2026-12-28T08:00:00Z'))).toBe('2027-01-25');
    expect(nextOpeningDay(madrid, at('2027-01-10T08:00:00Z'))).toBe('2027-01-25');
  });

  test('a round takes answers between its opening and its end, unless closed early', () => {
    const round = {
      opensAt: at('2026-12-28T08:00:00Z'),
      closesAt: at('2027-01-01T23:00:00Z'),
      closedAt: null,
    };
    expect(isRoundOpen(round, at('2026-12-28T07:59:00Z'))).toBe(false);
    expect(isRoundOpen(round, at('2026-12-30T12:00:00Z'))).toBe(true);
    expect(isRoundOpen(round, at('2027-01-01T23:00:00Z'))).toBe(false);
    const early = { ...round, closedAt: at('2026-12-29T10:00:00Z') };
    expect(isRoundOpen(early, at('2026-12-30T12:00:00Z'))).toBe(false);
    expect(isRoundOver(early, at('2026-12-30T12:00:00Z'))).toBe(true);
    expect(isRoundOver(round, at('2026-12-30T12:00:00Z'))).toBe(false);
    expect(isRoundOver(round, at('2027-01-01T23:00:00Z'))).toBe(true);
  });
});

describe('who answers', () => {
  test('members and up answer; guests do not, and no agent does whatever its role', () => {
    expect(mayAnswerCheckin('GUEST')).toBe(false);
    expect(mayAnswerCheckin('MEMBER')).toBe(true);
    expect(mayAnswerCheckin('OWNER')).toBe(true);
    expect(agentCan('MEMBER', 'checkin:answer')).toBe(false);
    expect(agentCan('MEMBER', 'checkin:configure')).toBe(false);
  });

  test('each teammate is rated once, never yourself, and only people in the team', () => {
    const team = new Set(['ben', 'cy']);
    expect(ratingsProblem([{ rateeId: 'ben' }, { rateeId: 'cy' }], 'ada', team)).toBeNull();
    expect(ratingsProblem([], 'ada', team)).toBeNull();
    expect(ratingsProblem([{ rateeId: 'ada' }], 'ada', team)).toBe('self');
    expect(ratingsProblem([{ rateeId: 'ben' }, { rateeId: 'ben' }], 'ada', team)).toBe('twice');
    expect(ratingsProblem([{ rateeId: 'guest' }], 'ada', team)).toBe('not_teammate');
  });
});

describe('what you see of your ratings', () => {
  test('nobody rated you, or fewer than three did: no counts at all', () => {
    expect(CHECKIN_MIN_RATERS).toBe(3);
    expect(resultOf([])).toEqual({ state: 'none' });
    expect(
      resultOf([
        { answer: 'yes', note: 'Great work' },
        { answer: 'no', note: null },
      ]),
    ).toEqual({ state: 'few' });
  });

  test('from three: counts and notes, the notes in order of answer and words, not of who', () => {
    const result = resultOf([
      { answer: 'no', note: 'Missed the deadline' },
      { answer: 'yes', note: '  Kept us moving ' },
      { answer: 'partly', note: '' },
      { answer: 'yes', note: 'Always on time' },
    ]);
    expect(result).toEqual({
      state: 'shown',
      counts: { yes: 2, partly: 1, no: 1 },
      notes: [
        { answer: 'yes', note: 'Always on time' },
        { answer: 'yes', note: 'Kept us moving' },
        { answer: 'no', note: 'Missed the deadline' },
      ],
    });
  });

  test('how the counts moved, only when both rounds showed counts', () => {
    const now = resultOf([
      { answer: 'yes', note: null },
      { answer: 'yes', note: null },
      { answer: 'partly', note: null },
    ]);
    const then = resultOf([
      { answer: 'yes', note: null },
      { answer: 'no', note: null },
      { answer: 'no', note: null },
    ]);
    expect(countsMoved(now, then)).toEqual({ yes: 1, partly: 1, no: -2 });
    expect(countsMoved(now, { state: 'few' })).toBeNull();
    expect(countsMoved({ state: 'none' }, then)).toBeNull();
  });
});
