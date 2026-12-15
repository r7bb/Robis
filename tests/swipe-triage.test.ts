import { describe, expect, test } from 'bun:test';
import { TRIAGE_PX, triageFor, triageIntent, triagePull } from '@robis/web/lib/swipe-triage.ts';

/** An inbox entry swiped with a finger: right for done, left to snooze. */

describe('swiping an inbox entry', () => {
  test('far enough right is done, far enough left snoozes', () => {
    expect(triageFor(TRIAGE_PX)).toBe('done');
    expect(triageFor(200)).toBe('done');
    expect(triageFor(-TRIAGE_PX)).toBe('snooze');
    expect(triageFor(-200)).toBe('snooze');
  });

  test('short of it either way does nothing', () => {
    expect(triageFor(0)).toBe(null);
    expect(triageFor(TRIAGE_PX - 1)).toBe(null);
    expect(triageFor(-(TRIAGE_PX - 1))).toBe(null);
  });

  test('the row follows the finger, then slows and stops, either way', () => {
    expect(triagePull(30)).toBe(30);
    expect(triagePull(-30)).toBe(-30);
    expect(triagePull(TRIAGE_PX)).toBe(TRIAGE_PX);
    const past = triagePull(TRIAGE_PX + 40);
    expect(past).toBeGreaterThan(TRIAGE_PX);
    expect(past).toBeLessThan(TRIAGE_PX + 40);
    expect(triagePull(1000)).toBe(triagePull(2000));
    expect(triagePull(-1000)).toBe(-triagePull(1000));
  });

  test('sideways either way is a swipe; up and down stays a scroll', () => {
    expect(triageIntent(40, 4)).toBe('swipe');
    expect(triageIntent(-40, 4)).toBe('swipe');
    expect(triageIntent(6, 40)).toBe('other');
    expect(triageIntent(3, 2)).toBe('undecided');
  });
});
