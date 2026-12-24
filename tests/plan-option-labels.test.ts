import { describe, expect, test } from 'bun:test';
import { cycleOption, releaseOption } from '@robis/web/lib/plan-option-labels.ts';

// An issue's Cycle and Release lists said their days as "2026-12-07 to
// 2026-12-20", which cut off in the rail. They now say the days as a person
// would: no year in the current one, and "to" between, never a dash.
const today = new Date('2026-12-24T10:00:00');

describe('a cycle in the list', () => {
  test('gives its days without the year when it is this year', () => {
    // Act
    const label = cycleOption(
      { name: 'Cycle 1', startsOn: '2026-12-07', endsOn: '2026-12-20' },
      today,
    );

    // Assert
    expect(label).toBe('Cycle 1 (7 Dec to 20 Dec)');
  });

  test('gives the year when a day falls in another year', () => {
    const label = cycleOption(
      { name: 'Cycle 2', startsOn: '2026-12-21', endsOn: '2027-01-03' },
      today,
    );
    expect(label).toBe('Cycle 2 (21 Dec to 3 Jan 2027)');
  });

  test('never uses a dash between the days', () => {
    const label = cycleOption({ name: 'C', startsOn: '2026-11-30', endsOn: '2026-12-13' }, today);
    expect(label).not.toMatch(/[–—-]/);
  });
});

describe('a release in the list', () => {
  test('says the day it is aimed at, plainly', () => {
    expect(
      releaseOption({ name: 'Design 1.0', shippedAt: null, targetOn: '2027-01-18' }, today),
    ).toBe('Design 1.0 (aimed at 18 Jan 2027)');
    expect(releaseOption({ name: '2.4', shippedAt: null, targetOn: '2026-12-30' }, today)).toBe(
      '2.4 (aimed at 30 Dec)',
    );
  });

  test('says shipped once shipped, and just the name with no day', () => {
    expect(
      releaseOption(
        { name: '2.3', shippedAt: '2026-12-01T10:00:00Z', targetOn: '2026-11-30' },
        today,
      ),
    ).toBe('2.3 (shipped)');
    expect(releaseOption({ name: 'Someday', shippedAt: null, targetOn: null }, today)).toBe(
      'Someday',
    );
  });
});
