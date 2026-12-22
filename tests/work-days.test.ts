import { describe, expect, test } from 'bun:test';
import {
  DAYS_OFF_MAX,
  daysOffOf,
  endDayOf,
  nextWorkDay,
  upcomingDaysOff,
  usableStart,
  workDayIndex,
  workDayOn,
} from '@robis/web/lib/work-days.ts';

/** A plan's working days on a calendar: weekdays only. 2027-01-04 is a Monday. */

describe('working days', () => {
  test('the next working day skips the weekend', () => {
    expect(nextWorkDay('2027-01-04')).toBe('2027-01-05');
    expect(nextWorkDay('2027-01-08')).toBe('2027-01-11');
    expect(nextWorkDay('2027-01-09')).toBe('2027-01-11');
  });

  test('counting on from the start skips weekends, and a weekend start means its Monday', () => {
    expect(workDayOn('2027-01-04', 0)).toBe('2027-01-04');
    expect(workDayOn('2027-01-04', 4)).toBe('2027-01-08');
    expect(workDayOn('2027-01-04', 5)).toBe('2027-01-11');
    expect(workDayOn('2027-01-07', 3)).toBe('2027-01-12');
    expect(workDayOn('2027-01-04', 12)).toBe('2027-01-20');
    expect(workDayOn('2027-01-09', 0)).toBe('2027-01-11');
    expect(workDayOn('2027-01-04', -3)).toBe('2027-01-04');
  });

  test('a stretch ends on the working day its last part falls in', () => {
    expect(endDayOf('2027-01-04', 0, 1)).toBe('2027-01-04');
    expect(endDayOf('2027-01-04', 1, 2.5)).toBe('2027-01-06');
    expect(endDayOf('2027-01-04', 0, 0.5)).toBe('2027-01-04');
    expect(endDayOf('2027-01-04', 2.5, 3)).toBe('2027-01-06');
    expect(endDayOf('2027-01-04', 3, 6)).toBe('2027-01-11');
  });

  test('a start day is used only when it is a real day in a sensible year', () => {
    expect(usableStart('2027-01-04')).toBe('2027-01-04');
    expect(usableStart('')).toBeNull();
    expect(usableStart('1999-12-31')).toBeNull();
    expect(usableStart('2950-01-01')).toBeNull();
    expect(usableStart('2027-13-40')).toBeNull();
    expect(usableStart('2027-02-30')).toBeNull();
  });

  test('days off are skipped as weekends are', () => {
    // Christmas on Friday 25 December 2026, New Year on Friday 1 January 2027.
    const off = new Set(['2026-12-25', '2027-01-01']);
    expect(workDayOn('2026-12-24', 1, off)).toBe('2026-12-28');
    expect(workDayOn('2026-12-25', 0, off)).toBe('2026-12-28');
    expect(workDayOn('2026-12-22', 8, off)).toBe('2027-01-05');
    expect(workDayOn('2026-12-22', 8)).toBe('2027-01-01');
    expect(endDayOf('2026-12-22', 2, 4, off)).toBe('2026-12-28');
  });

  test('days off are kept only when real, once each, in order, and capped', () => {
    expect(daysOffOf(['2027-01-01', 'soon', '2026-12-25', '2027-01-01'])).toEqual([
      '2026-12-25',
      '2027-01-01',
    ]);
    const many = Array.from({ length: 40 }, (_, i) => `2027-02-${String(i + 1).padStart(2, '0')}`);
    expect(daysOffOf(many.filter((day) => usableStart(day)))).toHaveLength(
      Math.min(DAYS_OFF_MAX, 28),
    );
  });

  test('a plan starts with the workspace days off from its start on, at most its cap', () => {
    const workspace = ['2026-11-26', '2026-12-25', '2027-01-01'];
    expect(upcomingDaysOff(workspace, '2026-12-22')).toEqual(['2026-12-25', '2027-01-01']);
    expect(upcomingDaysOff(workspace, '2026-12-25')).toEqual(['2026-12-25', '2027-01-01']);
    expect(upcomingDaysOff(workspace, '2027-01-02')).toEqual([]);
    const many = Array.from({ length: 60 }, (_, i) =>
      new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10),
    );
    expect(upcomingDaysOff(many, '2027-01-01')).toEqual(many.slice(0, DAYS_OFF_MAX));
  });

  test('the cap can be raised for the workspace list', () => {
    const many = Array.from({ length: 50 }, (_, i) =>
      new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10),
    );
    expect(daysOffOf(many, 60)).toHaveLength(50);
  });
});

describe('a date as a plan’s working day', () => {
  test('counts working days from the start, stepping over weekends and days off', () => {
    expect(workDayIndex('2027-01-04', '2027-01-04')).toBe(0);
    expect(workDayIndex('2027-01-04', '2027-01-11')).toBe(5);
    expect(workDayIndex('2027-01-04', '2027-01-11', new Set(['2027-01-05']))).toBe(4);
  });

  test('a start on a weekend counts from the Monday after', () => {
    expect(workDayIndex('2027-01-02', '2027-01-04')).toBe(0);
  });

  test('is null for a weekend, a day off, a day before the start or one too far ahead', () => {
    expect(workDayIndex('2027-01-04', '2027-01-09')).toBeNull();
    expect(workDayIndex('2027-01-04', '2027-01-05', new Set(['2027-01-05']))).toBeNull();
    expect(workDayIndex('2027-01-04', '2027-01-01')).toBeNull();
    expect(workDayIndex('2027-01-04', '2031-01-06')).toBeNull();
  });
});
