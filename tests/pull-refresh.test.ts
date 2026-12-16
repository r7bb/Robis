import { describe, expect, test } from 'bun:test';
import {
  PULL_MAX,
  PULL_TRIGGER,
  pullIntent,
  pullLetGo,
  pullShown,
} from '@robis/web/lib/pull-refresh.ts';

describe('a finger pulling the top of a screen down', () => {
  test('a small move is not decided yet', () => {
    expect(pullIntent(2, 4)).toBe('undecided');
  });

  test('mostly down is a pull; up, or mostly sideways, is something else', () => {
    expect(pullIntent(3, 30)).toBe('pull');
    expect(pullIntent(0, -30)).toBe('other');
    expect(pullIntent(30, 12)).toBe('other');
  });
});

describe('how far the mark comes down', () => {
  test('less than the finger, never above the top, never past the most', () => {
    expect(pullShown(-20)).toBe(0);
    expect(pullShown(40)).toBeLessThan(40);
    expect(pullShown(40)).toBeGreaterThan(0);
    expect(pullShown(5000)).toBeLessThanOrEqual(PULL_MAX);
    expect(pullShown(5000)).toBeCloseTo(PULL_MAX, 1);
  });

  test('the further it is pulled, the further it comes', () => {
    expect(pullShown(120)).toBeGreaterThan(pullShown(60));
  });
});

describe('letting go', () => {
  test('pulled far enough, it refreshes; short of it, it goes back', () => {
    expect(pullLetGo(PULL_TRIGGER)).toBe('refresh');
    expect(pullLetGo(PULL_TRIGGER - 1)).toBe('back');
  });

  test('a pull long enough to refresh can be reached', () => {
    expect(pullLetGo(pullShown(400))).toBe('refresh');
  });
});
