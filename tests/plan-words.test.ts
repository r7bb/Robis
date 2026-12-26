import { describe, expect, test } from 'bun:test';
import {
  awayNote,
  daysLabel,
  laneAwayLine,
  planDay,
  workingDaysLabel,
} from '@robis/web/features/plans/plan-words.ts';

const people = [
  { id: 'ana', name: 'Ana' },
  { id: 'ben', name: 'Ben' },
  { id: 'cy', name: 'Cy' },
];

describe('the days away note', () => {
  test('names each person away while their own tasks run, with how many days', () => {
    const away = new Map([
      ['ana', new Set([1, 2])],
      ['ben', new Set([0, 1])],
    ]);
    const tasks = [
      { assigneeId: 'ana', start: 0, end: 5 },
      { assigneeId: 'ben', start: 1, end: 2 },
    ];
    expect(awayNote(away, tasks, people)).toBe(
      'Days away worked round: Ana (2 days), Ben (1 day).',
    );
  });

  test('leaves out days after a person’s last task, and people with no tasks', () => {
    const away = new Map([
      ['ana', new Set([6, 7])],
      ['cy', new Set([0])],
    ]);
    expect(awayNote(away, [{ assigneeId: 'ana', start: 0, end: 5 }], people)).toBeNull();
  });

  test('leaves out days away before a person’s first task starts', () => {
    // Ana's only task waits on someone else until day 3: her day 0 away moved nothing.
    const away = new Map([['ana', new Set([0, 4])]]);
    expect(awayNote(away, [{ assigneeId: 'ana', start: 3, end: 6 }], people)).toBe(
      'Days away worked round: Ana (1 day).',
    );
  });

  test('says nothing when nobody is away', () => {
    expect(awayNote(new Map(), [{ assigneeId: 'ana', start: 0, end: 3 }], people)).toBeNull();
  });
});

describe('a count of days', () => {
  test('says one day or many, of the kind asked for', () => {
    expect(daysLabel(1)).toBe('1 day');
    expect(daysLabel(2.5)).toBe('2.5 days');
    expect(workingDaysLabel(14.5)).toBe('14.5 working days');
  });
});

describe('a lane’s days away', () => {
  // Monday 4 January 2027 is day 0.
  test('names the days away before the plan finishes, as dates', () => {
    expect(laneAwayLine(new Set([1, 9]), 5, '2027-01-04')).toBe(`Away ${planDay('2027-01-05')}`);
  });

  test('names three and counts the rest', () => {
    expect(laneAwayLine(new Set([4, 0, 1, 2, 3]), 10, '2027-01-04')).toBe(
      `Away ${['2027-01-04', '2027-01-05', '2027-01-06'].map(planDay).join('; ')} and 2 more`,
    );
  });

  test('steps over days off, and says nothing when nobody is away', () => {
    expect(laneAwayLine(new Set([1]), 5, '2027-01-04', new Set(['2027-01-05']))).toBe(
      `Away ${planDay('2027-01-06')}`,
    );
    expect(laneAwayLine(undefined, 5, '2027-01-04')).toBeNull();
    expect(laneAwayLine(new Set([7]), 5, '2027-01-04')).toBeNull();
  });
});
