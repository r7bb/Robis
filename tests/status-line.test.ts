import { describe, expect, test } from 'bun:test';
import { statusLine, untilLine } from '@robis/web/features/status/status-line.ts';

/** A status in words, on the reader's clock. */
describe('status lines', () => {
  const now = new Date(2026, 11, 9, 14, 30);
  const at = (...parts: [number, number, number, number?, number?]) =>
    new Date(...(parts as [number, number, number, number, number])).toISOString();

  test('later today reads as a time; midnight as tonight', () => {
    expect(untilLine(at(2026, 11, 9, 15, 30), now, 'en-GB')).toBe('until 15:30');
    expect(untilLine(at(2026, 11, 10, 0, 0), now, 'en-GB')).toBe('until tonight');
  });

  test('tomorrow says so with its time; later days by name and date', () => {
    expect(untilLine(at(2026, 11, 10, 9, 0), now, 'en-GB')).toBe('until tomorrow 09:00');
    expect(untilLine(at(2026, 11, 14, 0, 0), now, 'en-GB')).toBe('until Mon 14 Dec');
  });

  test('the whole status: emoji, words, and until when if it clears', () => {
    expect(
      statusLine(
        { emoji: '🗓️', text: 'In a meeting', until: at(2026, 11, 9, 15, 30) },
        now,
        'en-GB',
      ),
    ).toBe('🗓️ In a meeting, until 15:30');
    expect(statusLine({ emoji: '🌴', text: 'On holiday', until: null }, now)).toBe('🌴 On holiday');
    expect(statusLine({ emoji: '', text: 'Back at 3', until: null }, now)).toBe('Back at 3');
    expect(statusLine({ emoji: '🎧', text: '', until: null }, now)).toBe('🎧');
  });

  test('until when, in Spanish', () => {
    expect(untilLine(at(2026, 11, 9, 15, 30), now, 'es-ES', 'es')).toBe('hasta las 15:30');
    expect(untilLine(at(2026, 11, 10, 0, 0), now, 'es-ES', 'es')).toBe('hasta esta noche');
    expect(untilLine(at(2026, 11, 10, 9, 0), now, 'es-ES', 'es')).toBe('hasta mañana a las 09:00');
    expect(untilLine(at(2026, 11, 14, 0, 0), now, 'es-ES', 'es')).toMatch(/^hasta el lun/);
    expect(
      statusLine(
        { emoji: '🗓️', text: 'En una reunión', until: at(2026, 11, 9, 15, 30) },
        now,
        'es-ES',
        'es',
      ),
    ).toBe('🗓️ En una reunión, hasta las 15:30');
  });
});
