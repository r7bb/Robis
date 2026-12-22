import { describe, expect, test } from 'bun:test';
import { endDayOf, nextWorkDay, usableStart, workDayOn } from '@robis/web/lib/work-days.ts';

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
  });
});
