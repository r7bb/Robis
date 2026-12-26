import { afterEach, describe, expect, test } from 'bun:test';
import { setFormatLocale } from '@robis/web/lib/i18n/format.ts';
import { ago, formatRelative, formatUntil } from '@robis/web/lib/time.ts';

/**
 * How long ago, in words, for the Feed, Spaces and the security page: each
 * amount in its own unit, so five minutes reads as five minutes, never as
 * five seconds.
 */

const NOW = Date.parse('2026-11-25T08:00:00Z');
const before = (seconds: number) => new Date(NOW - seconds * 1000).toISOString();

afterEach(() => setFormatLocale('en', []));

describe('how long ago', () => {
  test('each amount in its own unit', () => {
    setFormatLocale('en', ['en-GB']);
    expect(ago(before(30), NOW)).toBe('30 seconds ago');
    expect(ago(before(5 * 60), NOW)).toBe('5 minutes ago');
    expect(ago(before(2 * 3600), NOW)).toBe('2 hours ago');
    expect(ago(before(31 * 3600), NOW)).toBe('yesterday');
    expect(ago(before(3 * 86_400), NOW)).toBe('3 days ago');
    expect(ago(before(10 * 86_400), NOW)).toBe('last week');
    expect(ago(before(400 * 86_400), NOW)).toBe('last year');
  });

  test('a moment that does not read as one says nothing, rather than failing', () => {
    expect(ago('not a date', NOW)).toBe('');
  });

  test('a moment slightly ahead, from a clock out of step, is now', () => {
    setFormatLocale('en', ['en-GB']);
    expect(ago(new Date(NOW + 5000).toISOString(), NOW)).toBe('now');
  });
});

describe('the short form beside a message', () => {
  test('says just now in the chosen language, then counts', () => {
    expect(formatRelative(before(20), NOW)).toBe('just now');
    expect(formatRelative(before(4 * 60), NOW)).toBe('4m');
    setFormatLocale('es', []);
    expect(formatRelative(before(20), NOW)).toBe('ahora mismo');
    setFormatLocale('en', []);
    expect(formatRelative(before(20), NOW)).toBe('just now');
  });
});

describe('how long until, in the chosen language', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');
  const after = (ms: number) => new Date(now + ms);

  test('reads the same in English as before', () => {
    setFormatLocale('en', []);
    expect(formatUntil(after(-1), now)).toBe('now');
    expect(formatUntil(after(30_000), now)).toBe('in under a minute');
    expect(formatUntil(after(8 * 60_000), now)).toBe('in 8 min');
    expect(formatUntil(after(60 * 60_000), now)).toBe('in 1 hour');
    expect(formatUntil(after(5 * 60 * 60_000), now)).toBe('in 5 hours');
    expect(formatUntil(after(24 * 60 * 60_000), now)).toBe('tomorrow');
    expect(formatUntil(after(3 * 24 * 60 * 60_000), now)).toBe('in 3 days');
  });

  test('follows Spanish when it is chosen', () => {
    setFormatLocale('es', []);
    expect(formatUntil(after(30_000), now)).toBe('en menos de un minuto');
    expect(formatUntil(after(60 * 60_000), now)).toBe('en 1 hora');
    expect(formatUntil(after(5 * 60 * 60_000), now)).toBe('en 5 horas');
    expect(formatUntil(after(24 * 60 * 60_000), now)).toBe('mañana');
    expect(formatUntil(after(3 * 24 * 60 * 60_000), now)).toBe('en 3 días');
  });
});
