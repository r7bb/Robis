import { afterEach, describe, expect, test } from 'bun:test';
import { describeDue, lateCount, localToday } from '@robis/web/lib/due-date.ts';
import { setFormatLocale } from '@robis/web/lib/i18n/format.ts';

describe('sub-issues running late', () => {
  test('counts those past their day that are not done or cancelled', () => {
    expect(
      lateCount(
        [
          { dueOn: '2026-11-17', status: 'TODO' },
          { dueOn: '2026-11-10', status: 'IN_PROGRESS' },
          { dueOn: '2026-11-17', status: 'DONE' },
          { dueOn: '2026-11-17', status: 'CANCELED' },
          { dueOn: '2026-11-18', status: 'TODO' },
          { dueOn: null, status: 'TODO' },
          { status: 'TODO' },
        ],
        '2026-11-18',
      ),
    ).toBe(2);
  });
});

/** How a due day reads on a card and an issue (C1). */

const TODAY = '2026-11-18';

describe('a due day', () => {
  test('reads relative while it is near', () => {
    expect(describeDue('2026-11-18', TODAY)).toEqual({ text: 'Due today', tone: 'soon' });
    expect(describeDue('2026-11-19', TODAY)).toEqual({ text: 'Due tomorrow', tone: 'soon' });
    expect(describeDue('2026-11-24', TODAY)).toEqual({ text: 'Due in 6 days', tone: 'soon' });
  });

  test('reads as a date once it is further off, across a month and a year', () => {
    expect(describeDue('2026-11-25', TODAY)).toEqual({ text: 'Due 25 Nov', tone: 'later' });
    expect(describeDue('2027-01-03', TODAY).text).toBe('Due 3 Jan');
  });

  test('says how late it is once passed', () => {
    expect(describeDue('2026-11-17', TODAY)).toEqual({ text: 'Overdue by 1 day', tone: 'overdue' });
    expect(describeDue('2026-10-31', TODAY).text).toBe('Overdue by 18 days');
  });

  test('finished work is never overdue', () => {
    expect(describeDue('2026-10-31', TODAY, true)).toEqual({ text: 'Due 31 Oct', tone: 'done' });
  });

  test('today is the viewer’s own calendar day', () => {
    expect(localToday(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
});

describe('a due day in the chosen language', () => {
  afterEach(() => setFormatLocale('en', []));

  test('reads in Spanish when Spanish is chosen, and in English again after', () => {
    setFormatLocale('es', []);
    expect(describeDue('2026-11-18', TODAY).text).toBe('Vence hoy');
    expect(describeDue('2026-11-19', TODAY).text).toBe('Vence mañana');
    expect(describeDue('2026-11-20', TODAY).text).toBe('Vence en 2 días');
    expect(describeDue('2026-11-17', TODAY).text).toBe('Con 1 día de retraso');
    expect(describeDue('2026-11-15', TODAY).text).toBe('Con 3 días de retraso');
    expect(describeDue('2026-12-30', TODAY).text).toMatch(/^Vence el 30 dic/);
    setFormatLocale('en', []);
    expect(describeDue('2026-11-15', TODAY).text).toBe('Overdue by 3 days');
    expect(describeDue('2026-11-17', TODAY).text).toBe('Overdue by 1 day');
  });
});
