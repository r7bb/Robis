import { describe, expect, test } from 'bun:test';
import { APP_TABS, tabBeside } from '@robis/web/lib/app-tabs.ts';
import { isUsualOrder, moveTab, tabOrderFrom } from '@robis/web/lib/tab-order.ts';

describe('tabOrderFrom', () => {
  test('reads an order that names every tab once', () => {
    const order = ['inbox', 'chat', 'boards', 'feed', 'search'];
    expect<readonly string[]>(tabOrderFrom(order)).toEqual(order);
  });

  test('falls back to the usual order for anything else', () => {
    expect(tabOrderFrom(null)).toEqual(APP_TABS);
    expect(tabOrderFrom(['inbox', 'chat'])).toEqual(APP_TABS);
    expect(tabOrderFrom(['inbox', 'inbox', 'boards', 'feed', 'search'])).toEqual(APP_TABS);
    expect(tabOrderFrom(['inbox', 'chat', 'boards', 'feed', 'settings'])).toEqual(APP_TABS);
  });
});

describe('moveTab', () => {
  test('moves a tab one place earlier or later', () => {
    expect(moveTab(APP_TABS, 'chat', 'earlier')).toEqual([
      'feed',
      'chat',
      'boards',
      'inbox',
      'search',
    ]);
    expect(moveTab(APP_TABS, 'chat', 'later')).toEqual([
      'feed',
      'boards',
      'inbox',
      'chat',
      'search',
    ]);
  });

  test('leaves the order as it is at either end', () => {
    expect(moveTab(APP_TABS, 'feed', 'earlier')).toBe(APP_TABS);
    expect(moveTab(APP_TABS, 'search', 'later')).toBe(APP_TABS);
  });
});

describe('isUsualOrder', () => {
  test('says whether an order is the usual one', () => {
    expect(isUsualOrder(APP_TABS)).toBe(true);
    expect(isUsualOrder(moveTab(APP_TABS, 'chat', 'earlier'))).toBe(false);
  });
});

describe('tabBeside in a chosen order', () => {
  test('swipes to the neighbours in that order', () => {
    const order = moveTab(APP_TABS, 'inbox', 'earlier');
    expect(tabBeside('inbox', 'previous', order)).toBe('boards');
    expect(tabBeside('inbox', 'next', order)).toBe('chat');
    expect(tabBeside('search', 'next', order)).toBeNull();
  });
});
