import { describe, expect, test } from 'bun:test';
import {
  AWAY_SHARE,
  DECIDE_PX,
  FLICK_SPEED,
  swipeCloses,
  swipeIntent,
  towardsEdge,
} from '@robis/web/lib/swipe-away.ts';

/*
 * The issue peek on a phone, swiped back to its edge: across and towards
 * the edge it follows the finger; a scroll stays a scroll; let go far
 * enough, or flicked, it closes.
 */

describe('swipeIntent', () => {
  test('a finger that has barely moved is not decided', () => {
    expect(swipeIntent(DECIDE_PX - 1, 0)).toBe('undecided');
  });

  test('across, towards the edge, is a swipe', () => {
    expect(swipeIntent(30, 5)).toBe('swipe');
  });

  test('mostly down is a scroll, not a swipe', () => {
    expect(swipeIntent(12, 30)).toBe('other');
  });

  test('away from the edge is not a swipe', () => {
    expect(swipeIntent(-30, 0)).toBe('other');
  });
});

describe('swipeCloses', () => {
  test('a third of the way across closes it, however slow', () => {
    expect(AWAY_SHARE).toBeCloseTo(1 / 3, 1);
    expect(swipeCloses(390 * AWAY_SHARE + 1, 2000, 390)).toBe(true);
    expect(swipeCloses(390 * AWAY_SHARE - 30, 2000, 390)).toBe(false);
  });

  test('a quick flick closes it, however short', () => {
    expect(swipeCloses(60, 60 / FLICK_SPEED, 390)).toBe(true);
    expect(swipeCloses(60, 60 / FLICK_SPEED + 100, 390)).toBe(false);
  });

  test('back where it started never closes it', () => {
    expect(swipeCloses(0, 10, 390)).toBe(false);
    expect(swipeCloses(-50, 10, 390)).toBe(false);
  });
});

describe('towardsEdge', () => {
  test('a sheet on the right counts a move to the right as towards its edge', () => {
    expect(towardsEdge(30, 'right')).toBe(30);
    expect(towardsEdge(-30, 'right')).toBe(-30);
  });

  test('a drawer on the left counts a move to the left as towards its edge', () => {
    expect(towardsEdge(-30, 'left')).toBe(30);
    expect(swipeIntent(towardsEdge(-30, 'left'), 5)).toBe('swipe');
    expect(swipeIntent(towardsEdge(30, 'left'), 5)).toBe('other');
  });
});
