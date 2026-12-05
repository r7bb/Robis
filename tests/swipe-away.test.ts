import { describe, expect, test } from 'bun:test';
import {
  AWAY_SHARE,
  alongEdge,
  DECIDE_PX,
  FLICK_SPEED,
  swipeCloses,
  swipeIntent,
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

describe('alongEdge', () => {
  test('a sheet on the right counts a move to the right as towards its edge', () => {
    expect(alongEdge(30, 4, 'right')).toEqual({ along: 30, across: 4 });
    expect(alongEdge(-30, 4, 'right').along).toBe(-30);
  });

  test('a drawer on the left counts a move to the left as towards its edge', () => {
    expect(alongEdge(-30, 4, 'left')).toEqual({ along: 30, across: 4 });
    const { along, across } = alongEdge(-30, 5, 'left');
    expect(swipeIntent(along, across)).toBe('swipe');
    expect(swipeIntent(alongEdge(30, 5, 'left').along, 5)).toBe('other');
  });

  test('a menu at the bottom counts a move down as towards its edge, and across as across', () => {
    expect(alongEdge(4, 30, 'bottom')).toEqual({ along: 30, across: 4 });
    const down = alongEdge(3, 40, 'bottom');
    expect(swipeIntent(down.along, down.across)).toBe('swipe');
    const sideways = alongEdge(40, 3, 'bottom');
    expect(swipeIntent(sideways.along, sideways.across)).toBe('other');
  });
});
