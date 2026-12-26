import { describe, expect, test } from 'bun:test';
import {
  backSwipeIntent,
  backSwipeOutcome,
  tabSwipeIntent,
  tabSwipeOutcome,
} from '@robis/web/lib/tab-swipe.ts';

/** A finger swiping across a phone's screen, moving between the five screens. */
const WIDTH = 400;

describe('which way a finger is going', () => {
  test('sideways and well more than up or down is a swipe; a scroll stays a scroll', () => {
    expect(tabSwipeIntent(4, 1)).toBe('undecided');
    expect(tabSwipeIntent(-40, 6)).toBe('swipe');
    expect(tabSwipeIntent(40, 6)).toBe('swipe');
    expect(tabSwipeIntent(20, 30)).toBe('other');
  });
});

describe('where letting go takes you', () => {
  test('far enough left is the next screen, right the one before', () => {
    expect(tabSwipeOutcome(-120, 400, WIDTH, 'boards')).toBe('next');
    expect(tabSwipeOutcome(120, 400, WIDTH, 'boards')).toBe('previous');
  });

  test('a short slow swipe springs back; a short quick flick still goes', () => {
    expect(tabSwipeOutcome(-60, 400, WIDTH, 'boards')).toBeNull();
    expect(tabSwipeOutcome(-60, 60, WIDTH, 'boards')).toBe('next');
  });

  test('past the first screen opens the menu; past the last, nothing', () => {
    expect(tabSwipeOutcome(150, 300, WIDTH, 'feed')).toBe('drawer');
    expect(tabSwipeOutcome(-150, 300, WIDTH, 'search')).toBeNull();
  });
});

describe('swiping back from a screen that is not one of the five', () => {
  test('a swipe right is a swipe, a swipe left is left to scroll', () => {
    expect(backSwipeIntent(30, 2)).toBe('swipe');
    expect(backSwipeIntent(-30, 2)).toBe('other');
    expect(backSwipeIntent(3, 2)).toBe('undecided');
    expect(backSwipeIntent(5, 40)).toBe('other');
  });

  test('goes back when let go far enough, or flicked', () => {
    expect(backSwipeOutcome(120, 600, 390)).toBe('back');
    expect(backSwipeOutcome(60, 50, 390)).toBe('back');
    expect(backSwipeOutcome(40, 600, 390)).toBeNull();
    expect(backSwipeOutcome(-200, 100, 390)).toBeNull();
  });
});
