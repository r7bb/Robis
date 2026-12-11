import { describe, expect, test } from 'bun:test';
import { stepSpot, yearGrid } from '@robis/web/features/profiles/activity-grid-model.ts';

// A Wednesday: this week's Thursday to Sunday are still to come.
const { weeks } = yearGrid([], '2026-12-09');
const last = weeks.length - 1;

describe('the year by keyboard', () => {
  test('left and right a week, up and down a day', () => {
    expect(stepSpot(weeks, { column: 10, row: 3 }, 'ArrowLeft')).toEqual({ column: 9, row: 3 });
    expect(stepSpot(weeks, { column: 10, row: 3 }, 'ArrowRight')).toEqual({ column: 11, row: 3 });
    expect(stepSpot(weeks, { column: 10, row: 3 }, 'ArrowUp')).toEqual({ column: 10, row: 2 });
    expect(stepSpot(weeks, { column: 10, row: 3 }, 'ArrowDown')).toEqual({ column: 10, row: 4 });
  });

  test('never off the grid', () => {
    expect(stepSpot(weeks, { column: 0, row: 0 }, 'ArrowLeft')).toEqual({ column: 0, row: 0 });
    expect(stepSpot(weeks, { column: 0, row: 0 }, 'ArrowUp')).toEqual({ column: 0, row: 0 });
    expect(stepSpot(weeks, { column: 3, row: 6 }, 'ArrowDown')).toEqual({ column: 3, row: 6 });
  });

  test('never onto a day still to come: today instead; End is today, Home the first day', () => {
    expect(stepSpot(weeks, { column: last - 1, row: 5 }, 'ArrowRight')).toEqual({
      column: last,
      row: 2,
    });
    expect(stepSpot(weeks, { column: last, row: 2 }, 'ArrowDown')).toEqual({
      column: last,
      row: 2,
    });
    expect(stepSpot(weeks, { column: 20, row: 1 }, 'End')).toEqual({ column: last, row: 2 });
    expect(stepSpot(weeks, { column: 20, row: 1 }, 'Home')).toEqual({ column: 0, row: 0 });
  });

  test('any other key: nothing', () => {
    expect(stepSpot(weeks, { column: 1, row: 1 }, 'Enter')).toBeNull();
  });
});
