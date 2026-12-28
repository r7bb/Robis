import { describe, expect, test } from 'bun:test';
import { meetingBadge } from '@robis/web/features/meetings/meeting-badge.ts';

/**
 * A meeting's badge in the list: how long until it starts, "now" while it
 * runs, and once it has ended, how long ago, muted. A meeting held a week
 * ago said "now" under Recent (seen checking the demo, 2026-12-28).
 */

const START = Date.parse('2026-12-21T15:00:00Z');
const MINUTE = 60_000;
const at = (minutesFromStart: number) => START + minutesFromStart * MINUTE;

describe('a meeting’s badge', () => {
  test('before it starts: the countdown, in the accent', () => {
    expect(meetingBadge(new Date(START), 45, at(-90))).toMatchObject({
      tone: 'accent',
      ended: false,
    });
  });

  test('while it runs: still the accent, which says now', () => {
    expect(meetingBadge(new Date(START), 45, at(10))).toMatchObject({
      tone: 'accent',
      ended: false,
    });
    expect(meetingBadge(new Date(START), 45, at(44))).toMatchObject({ ended: false });
  });

  test('once it has ended: muted, how long ago', () => {
    expect(meetingBadge(new Date(START), 45, at(45))).toMatchObject({ tone: 'muted', ended: true });
    expect(meetingBadge(new Date(START), 45, at(7 * 24 * 60))).toMatchObject({ ended: true });
    expect(meetingBadge(new Date(START), 45, at(7 * 24 * 60)).text).not.toBe('now');
  });
});
