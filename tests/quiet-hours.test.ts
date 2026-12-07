import { describe, expect, test } from 'bun:test';
import { clockOf, inQuietHours, minutesOf } from '@robis/shared';

describe('a clock time', () => {
  test('read as minutes after midnight, and written back', () => {
    expect(minutesOf('00:00')).toBe(0);
    expect(minutesOf('22:30')).toBe(22 * 60 + 30);
    expect(clockOf(22 * 60 + 30)).toBe('22:30');
    expect(clockOf(7 * 60)).toBe('07:00');
  });

  test('anything else is not one', () => {
    expect(minutesOf('24:00')).toBeNull();
    expect(minutesOf('7:00')).toBeNull();
    expect(minutesOf('22:60')).toBeNull();
    expect(minutesOf('ten')).toBeNull();
  });
});

describe('whether a moment falls in quiet hours', () => {
  const at = (iso: string) => new Date(iso);
  const night = { from: 22 * 60, until: 7 * 60 };

  test('a stretch past midnight, on the person’s own clock', () => {
    expect(inQuietHours(at('2026-12-06T23:30:00Z'), night.from, night.until, 'UTC')).toBe(true);
    expect(inQuietHours(at('2026-12-07T06:59:00Z'), night.from, night.until, 'UTC')).toBe(true);
    expect(inQuietHours(at('2026-12-07T07:00:00Z'), night.from, night.until, 'UTC')).toBe(false);
    expect(inQuietHours(at('2026-12-06T12:00:00Z'), night.from, night.until, 'UTC')).toBe(false);
  });

  test('the same moment is quiet in one zone and not in another', () => {
    // 23:30 in London is 18:30 in New York.
    const moment = at('2026-12-06T23:30:00Z');
    expect(inQuietHours(moment, night.from, night.until, 'Europe/London')).toBe(true);
    expect(inQuietHours(moment, night.from, night.until, 'America/New_York')).toBe(false);
  });

  test('a stretch within a day, and one that starts and ends together, which is none', () => {
    const lunch = { from: 12 * 60, until: 13 * 60 };
    expect(inQuietHours(at('2026-12-06T12:30:00Z'), lunch.from, lunch.until, 'UTC')).toBe(true);
    expect(inQuietHours(at('2026-12-06T13:00:00Z'), lunch.from, lunch.until, 'UTC')).toBe(false);
    expect(inQuietHours(at('2026-12-06T12:30:00Z'), 600, 600, 'UTC')).toBe(false);
  });
});
