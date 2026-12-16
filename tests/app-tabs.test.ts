import { describe, expect, test } from 'bun:test';
import {
  APP_TABS,
  badgeText,
  chatWaiting,
  tabAt,
  tabBeside,
  tabHref,
  tabTap,
} from '@robis/web/lib/app-tabs.ts';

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

  test('chat and the inbox are screens of their own now', () => {
    expect(tabAt('/workspaces/w1/chat', ws)).toBe('chat');
    expect(tabAt('/workspaces/w1/inbox', ws)).toBe('inbox');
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

describe('the five screens, in the order a finger moves through them', () => {
  test('feed, boards, chat, inbox, search, each at its own address', () => {
    expect(APP_TABS).toEqual(['feed', 'boards', 'chat', 'inbox', 'search']);
    expect(APP_TABS.map((tab) => tabHref(tab, ws))).toEqual([
      '/workspaces/w1/feed',
      '/workspaces/w1',
      '/workspaces/w1/chat',
      '/workspaces/w1/inbox',
      '/workspaces/w1/search',
    ]);
  });

  test('the screen beside, either way, and none past the ends', () => {
    expect(tabBeside('boards', 'next')).toBe('chat');
    expect(tabBeside('boards', 'previous')).toBe('feed');
    expect(tabBeside('search', 'next')).toBeNull();
    expect(tabBeside('feed', 'previous')).toBeNull();
  });
});

describe('a tab tapped', () => {
  test('another screen is gone to', () => {
    expect(tabTap(`/workspaces/${ws}/feed`, 'chat', ws)).toBe('go');
  });

  test('the screen already showing, at its top level, goes back to the top', () => {
    expect(tabTap(`/workspaces/${ws}/feed`, 'feed', ws)).toBe('top');
    expect(tabTap(`/workspaces/${ws}`, 'boards', ws)).toBe('top');
  });

  test('on a board, Boards goes back to the top: the screen is the board', () => {
    expect(tabTap(`/workspaces/${ws}/projects/p1`, 'boards', ws)).toBe('top');
  });

  test('from a page deeper in the same screen, it goes back to the screen itself', () => {
    expect(tabTap(`/workspaces/${ws}/search/saved`, 'search', ws)).toBe('go');
  });
});

describe('Search tapped again', () => {
  test('on the Search screen itself, a tap goes to the search box', () => {
    expect(tabTap(`/workspaces/${ws}/search`, 'search', ws)).toBe('find');
  });

  test('from elsewhere it is gone to as any screen is', () => {
    expect(tabTap(`/workspaces/${ws}/feed`, 'search', ws)).toBe('go');
  });
});
