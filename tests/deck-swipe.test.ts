import { describe, expect, test } from 'bun:test';
import {
  cardPose,
  deckIntent,
  flingPose,
  gestureFor,
  gestureShown,
  MAX_TURN_DEG,
} from '@robis/web/lib/deck-swipe.ts';
import { DECIDE_PX } from '@robis/web/lib/swipe-away.ts';

/** A catch-up card under a finger: right for done, left to snooze, up to open it. */

const SIZE = { width: 360, height: 480 };
const SLOW_MS = 2000;

describe('which way a finger is going', () => {
  test('not decided until it has moved a little', () => {
    expect(deckIntent(DECIDE_PX - 2, 0)).toBe('undecided');
    expect(deckIntent(0, 0)).toBe('undecided');
  });

  test('more across than up or down is sideways, either way', () => {
    expect(deckIntent(30, 8)).toBe('sideways');
    expect(deckIntent(-30, -8)).toBe('sideways');
  });

  test('clearly upwards is up; downwards is nothing the deck does', () => {
    expect(deckIntent(4, -40)).toBe('up');
    expect(deckIntent(4, 40)).toBe('other');
  });
});

describe('what letting go does', () => {
  test('a third of the way right is done, left snoozes', () => {
    expect(gestureFor('sideways', SIZE.width * 0.34, 0, SLOW_MS, SIZE)).toBe('done');
    expect(gestureFor('sideways', -SIZE.width * 0.34, 0, SLOW_MS, SIZE)).toBe('snooze');
  });

  test('short of it, slowly, springs back', () => {
    expect(gestureFor('sideways', 60, 0, SLOW_MS, SIZE)).toBeNull();
    expect(gestureFor('up', 0, -60, SLOW_MS, SIZE)).toBeNull();
  });

  test('a flick acts however short', () => {
    expect(gestureFor('sideways', 50, 0, 50, SIZE)).toBe('done');
    expect(gestureFor('sideways', -50, 0, 50, SIZE)).toBe('snooze');
    expect(gestureFor('up', 0, -50, 50, SIZE)).toBe('open');
  });

  test('far enough up opens it', () => {
    expect(gestureFor('up', 0, -SIZE.height * 0.34, SLOW_MS, SIZE)).toBe('open');
  });

  test('a finger brought back the other way does not act', () => {
    expect(gestureFor('up', 0, 30, 50, SIZE)).toBeNull();
    expect(gestureFor('undecided', 5, 0, 50, SIZE)).toBeNull();
    expect(gestureFor('other', 0, 200, 50, SIZE)).toBeNull();
  });
});

describe('what the card says it will do, as it is pulled', () => {
  test('by distance only, so it never promises what a slow let go will not do', () => {
    expect(gestureShown('sideways', 200, 0, SIZE)).toBe('done');
    expect(gestureShown('sideways', -200, 0, SIZE)).toBe('snooze');
    expect(gestureShown('up', 0, -200, SIZE)).toBe('open');
    expect(gestureShown('sideways', 40, 0, SIZE)).toBeNull();
  });
});

describe('where the card sits', () => {
  test('sideways it follows the finger across and tilts, no more than a little', () => {
    const pose = cardPose('sideways', 120, 30, SIZE.width);
    expect(pose.x).toBe(120);
    expect(pose.turn).toBeGreaterThan(0);
    expect(cardPose('sideways', 5000, 0, SIZE.width).turn).toBe(MAX_TURN_DEG);
    expect(cardPose('sideways', -5000, 0, SIZE.width).turn).toBe(-MAX_TURN_DEG);
  });

  test('up it rises with the finger, never down below its place', () => {
    expect(cardPose('up', 10, -80, SIZE.width)).toEqual({ x: 0, y: -80, turn: 0 });
    expect(cardPose('up', 0, 50, SIZE.width).y).toBe(0);
  });

  test('undecided or elsewhere it stays put', () => {
    expect(cardPose('undecided', 5, 5, SIZE.width)).toEqual({ x: 0, y: 0, turn: 0 });
    expect(cardPose('other', 0, 90, SIZE.width)).toEqual({ x: 0, y: 0, turn: 0 });
  });

  test('flung off the screen the way it went', () => {
    expect(flingPose('done', SIZE).x).toBeGreaterThan(SIZE.width);
    expect(flingPose('snooze', SIZE).x).toBeLessThan(-SIZE.width);
    const open = flingPose('open', SIZE);
    expect(open.x).toBe(0);
    expect(open.y).toBeLessThan(-SIZE.height / 2);
  });
});
