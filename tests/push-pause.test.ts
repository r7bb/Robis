import { describe, expect, test } from 'bun:test';
import { isPaused, PAUSE_CHOICES, pauseUntil } from '@robis/shared';

/** Pausing pushes for now: when a pause ends, and whether one is on. */
describe('pausing pushes', () => {
  const afternoon = new Date(2026, 11, 9, 14, 30);

  test('an hour or four from now', () => {
    expect(pauseUntil('1h', afternoon).getTime()).toBe(afternoon.getTime() + 3_600_000);
    expect(pauseUntil('4h', afternoon).getTime()).toBe(afternoon.getTime() + 4 * 3_600_000);
  });

  test('until morning is the next 09:00: tomorrow from the afternoon, today before nine', () => {
    expect(pauseUntil('morning', afternoon)).toEqual(new Date(2026, 11, 10, 9));
    expect(pauseUntil('morning', new Date(2026, 11, 9, 2, 15))).toEqual(new Date(2026, 11, 9, 9));
    expect(pauseUntil('morning', new Date(2026, 11, 9, 9, 0))).toEqual(new Date(2026, 11, 10, 9));
  });

  test('paused while the end is ahead; not at it, past it, or with none', () => {
    expect(isPaused(new Date(afternoon.getTime() + 1), afternoon)).toBe(true);
    expect(isPaused(afternoon, afternoon)).toBe(false);
    expect(isPaused(new Date(afternoon.getTime() - 1), afternoon)).toBe(false);
    expect(isPaused(null, afternoon)).toBe(false);
  });

  test('every choice is offered once', () => {
    expect(new Set(PAUSE_CHOICES.map((choice) => choice.value)).size).toBe(PAUSE_CHOICES.length);
  });
});
