import { afterEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { formatHour, setFormatLocale } from '@robis/web/lib/i18n/format.ts';

/**
 * The calendar's hours down the side follow the reader's clock, as the
 * time now beside them does: "9 AM" where the clock runs to twelve, "09:00"
 * where it runs to twenty-four. Before, the hours were always "23:00" while
 * the time now read "11:48 PM", and the "PM" wrapped out of sight.
 */
afterEach(() => setFormatLocale('en', []));

describe('formatHour', () => {
  test('a twelve-hour clock says the hour and AM or PM', () => {
    setFormatLocale('en', ['en-US']);
    expect(formatHour(9)).toBe('9 AM');
    expect(formatHour(23)).toBe('11 PM');
    expect(formatHour(0)).toBe('12 AM');
  });

  test('a twenty-four-hour clock says it with minutes, as before', () => {
    setFormatLocale('en', ['en-GB']);
    expect(formatHour(9)).toBe('09:00');
    expect(formatHour(23)).toBe('23:00');
  });
});

describe('the hour rail', () => {
  const parts = readFileSync(
    join(import.meta.dir, '../frontend/features/calendar/week-parts.tsx'),
    'utf8',
  );

  test('labels each hour with formatHour', () => {
    expect(parts).toContain('{formatHour(hour)}');
    expect(parts).not.toContain("padStart(2, '0')}:00");
  });

  test('keeps the time now on one line, inside the rail', () => {
    expect(parts).toContain(
      'absolute right-0 z-10 -translate-y-1/2 whitespace-nowrap rounded bg-rose-600',
    );
  });
});
