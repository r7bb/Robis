import { describe, expect, test } from 'bun:test';
import { arrivalTracker } from '@robis/web/lib/use-arrivals.ts';

/**
 * Which items arrived live, to animate them in: none of what was there when
 * the list loaded, only what turned up afterwards on its newest end, and
 * never older items paged in at the other end.
 */

describe('arrivals', () => {
  test('nothing on the first load; what appears after, at the newest end', () => {
    const feed = arrivalTracker('first');
    feed.see(['c', 'b', 'a'], true);
    expect(['a', 'b', 'c'].some((key) => feed.arrived(key))).toBe(false);
    feed.see(['d', 'c', 'b', 'a'], true);
    expect(feed.arrived('d')).toBe(true);
    expect(feed.arrived('c')).toBe(false);
  });

  test('older items paged in at the far end are not arrivals', () => {
    const feed = arrivalTracker('first');
    feed.see(['c', 'b'], true);
    feed.see(['c', 'b', 'a', 'z'], true);
    expect(feed.arrived('a')).toBe(false);
    expect(feed.arrived('z')).toBe(false);
    // A chat lists the newest last: new ones arrive at the end.
    const chat = arrivalTracker('last');
    chat.see(['m1', 'm2'], true);
    chat.see(['m0', 'm1', 'm2', 'm3'], true);
    expect(chat.arrived('m3')).toBe(true);
    expect(chat.arrived('m0')).toBe(false);
  });

  test('nothing counts before the list has loaded; an empty loaded list counts', () => {
    const waiting = arrivalTracker('first');
    waiting.see([], false);
    waiting.see(['a'], true);
    expect(waiting.arrived('a')).toBe(false);
    const empty = arrivalTracker('first');
    empty.see([], true);
    empty.see(['a'], true);
    expect(empty.arrived('a')).toBe(true);
  });

  test('seeing the same list twice (a render done twice) changes nothing', () => {
    const feed = arrivalTracker('first');
    feed.see(['b', 'a'], true);
    feed.see(['c', 'b', 'a'], true);
    feed.see(['c', 'b', 'a'], true);
    expect(feed.arrived('c')).toBe(true);
    expect(feed.arrived('b')).toBe(false);
  });
});
