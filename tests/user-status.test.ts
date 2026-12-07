import { describe, expect, test } from 'bun:test';
import { CLEAR_AFTER, clearAt, liveStatus, STATUS_PRESETS } from '@robis/shared';

/** A person's status: what shows, and when it clears by itself. */
describe('user status', () => {
  const now = new Date(2026, 11, 9, 14, 30); // a Wednesday, 14:30 local

  test('an emoji and words show, with when they clear', () => {
    const until = new Date(now.getTime() + 60_000);
    expect(
      liveStatus({ statusEmoji: '🗓️', statusText: 'In a meeting', statusUntil: until }, now),
    ).toEqual({ emoji: '🗓️', text: 'In a meeting', until: until.toISOString() });
  });

  test('either alone is a status; neither is none', () => {
    expect(liveStatus({ statusEmoji: '🎧', statusText: null, statusUntil: null }, now)).toEqual({
      emoji: '🎧',
      text: '',
      until: null,
    });
    expect(
      liveStatus({ statusEmoji: null, statusText: 'Back at 3', statusUntil: null }, now)?.text,
    ).toBe('Back at 3');
    expect(liveStatus({ statusEmoji: null, statusText: null, statusUntil: null }, now)).toBeNull();
    expect(liveStatus({ statusEmoji: '', statusText: '', statusUntil: null }, now)).toBeNull();
  });

  test('a status past its time is not shown; at its very moment it has gone', () => {
    const stored = { statusEmoji: '🚌', statusText: 'Commuting' };
    expect(liveStatus({ ...stored, statusUntil: new Date(now.getTime() - 1) }, now)).toBeNull();
    expect(liveStatus({ ...stored, statusUntil: now }, now)).toBeNull();
  });

  test('timed choices clear that long after now', () => {
    expect(clearAt('30m', now)?.getTime()).toBe(now.getTime() + 30 * 60_000);
    expect(clearAt('1h', now)?.getTime()).toBe(now.getTime() + 60 * 60_000);
    expect(clearAt('4h', now)?.getTime()).toBe(now.getTime() + 4 * 60 * 60_000);
    expect(clearAt('never', now)).toBeNull();
  });

  test('today clears at the coming midnight; this week at the coming Monday', () => {
    expect(clearAt('today', now)).toEqual(new Date(2026, 11, 10));
    expect(clearAt('week', now)).toEqual(new Date(2026, 11, 14));
    // Set on a Monday, this week runs to the next Monday, not to tonight.
    expect(clearAt('week', new Date(2026, 11, 14, 9))).toEqual(new Date(2026, 11, 21));
    // Set on a Sunday, it is the next day.
    expect(clearAt('week', new Date(2026, 11, 13, 20))).toEqual(new Date(2026, 11, 14));
  });

  test('every preset clears by a choice that is offered', () => {
    const offered = new Set(CLEAR_AFTER.map((choice) => choice.value));
    for (const preset of STATUS_PRESETS) expect(offered.has(preset.clear)).toBe(true);
  });
});
