import { describe, expect, test } from 'bun:test';
import { badgeText, chatWaiting, tabAt } from '@robis/web/lib/app-tabs.ts';

const ws = 'w1';

describe('the tab a phone shows as current', () => {
  test('the workspace itself and any board are Boards', () => {
    expect(tabAt('/workspaces/w1', ws)).toBe('boards');
    expect(tabAt('/workspaces/w1/projects/p1', ws)).toBe('boards');
    expect(tabAt('/workspaces/w1/projects/p1/issues/i1', ws)).toBe('boards');
  });

  test('feed and search, and pages under them', () => {
    expect(tabAt('/workspaces/w1/feed', ws)).toBe('feed');
    expect(tabAt('/workspaces/w1/search', ws)).toBe('search');
  });

  test('pages with no tab of their own leave none lit', () => {
    expect(tabAt('/workspaces/w1/calendar', ws)).toBeNull();
    expect(tabAt('/workspaces/w1/feedback', ws)).toBeNull();
    expect(tabAt('/workspaces/w2/feed', ws)).toBeNull();
  });
});

describe('badges', () => {
  test('nothing waiting shows no badge; past 99 it caps', () => {
    expect(badgeText(0)).toBeNull();
    expect(badgeText(7)).toBe('7');
    expect(badgeText(140)).toBe('99+');
  });

  test('chat counts every room with messages waiting', () => {
    expect(chatWaiting(new Map())).toBe(0);
    expect(
      chatWaiting(
        new Map([
          ['a', 3],
          ['b', 0],
          ['c', 2],
        ]),
      ),
    ).toBe(5);
  });
});
