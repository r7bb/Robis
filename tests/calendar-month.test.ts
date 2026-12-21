import { describe, expect, test } from 'bun:test';
import { monthWeeks, stepFocus, stepMonth } from '@robis/web/features/calendar/month-model.ts';
import { dateKey } from '@robis/web/features/calendar/week-model.ts';

const day = (year: number, month: number, d: number) => ({
  year,
  month,
  day: d,
  hour: 0,
  minute: 0,
});

describe('the small month', () => {
  test('starts on the Monday on or before the first and ends on the Sunday on or after the last', () => {
    // December 2026 begins on a Tuesday and ends on a Thursday.
    const weeks = monthWeeks({ year: 2026, month: 12 });
    expect(weeks).toHaveLength(5);
    expect(dateKey(weeks[0]![0]!)).toBe('2026-11-30');
    expect(dateKey(weeks.at(-1)!.at(-1)!)).toBe('2027-01-03');
    expect(weeks.every((week) => week.length === 7)).toBe(true);
  });

  test('a month that begins on Monday and ends on Sunday needs only its own weeks', () => {
    // February 2027 runs Monday 1 to Sunday 28.
    const weeks = monthWeeks({ year: 2027, month: 2 });
    expect(weeks).toHaveLength(4);
    expect(dateKey(weeks[0]![0]!)).toBe('2027-02-01');
    expect(dateKey(weeks[3]![6]!)).toBe('2027-02-28');
  });

  test('a month spread over six rows keeps them all', () => {
    // August 2026 begins on a Saturday and has 31 days.
    expect(monthWeeks({ year: 2026, month: 8 })).toHaveLength(6);
  });

  test('stepping months crosses years both ways', () => {
    expect(stepMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(stepMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(stepMonth({ year: 2026, month: 5 }, -17)).toEqual({ year: 2024, month: 12 });
  });
});

describe('moving the focus in the small month', () => {
  const thursday = day(2026, 12, 31);

  test('arrows move by a day and a week, across the month end', () => {
    expect(dateKey(stepFocus(thursday, 'ArrowRight')!)).toBe('2027-01-01');
    expect(dateKey(stepFocus(thursday, 'ArrowLeft')!)).toBe('2026-12-30');
    expect(dateKey(stepFocus(thursday, 'ArrowDown')!)).toBe('2027-01-07');
    expect(dateKey(stepFocus(thursday, 'ArrowUp')!)).toBe('2026-12-24');
  });

  test('Home and End go to the Monday and Sunday of the week', () => {
    expect(dateKey(stepFocus(thursday, 'Home')!)).toBe('2026-12-28');
    expect(dateKey(stepFocus(thursday, 'End')!)).toBe('2027-01-03');
  });

  test('Page Up and Page Down keep the day, inside a shorter month', () => {
    expect(dateKey(stepFocus(day(2027, 1, 31), 'PageDown')!)).toBe('2027-02-28');
    expect(dateKey(stepFocus(day(2027, 3, 31), 'PageUp')!)).toBe('2027-02-28');
    expect(dateKey(stepFocus(day(2028, 3, 30), 'PageUp')!)).toBe('2028-02-29');
  });

  test('other keys do not move it', () => {
    expect(stepFocus(thursday, 'Enter')).toBeNull();
  });
});
