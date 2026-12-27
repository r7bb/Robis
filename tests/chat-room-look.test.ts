import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { railLook, tabInk } from '@robis/web/features/chat/room-look.ts';
import { roomTabs } from '@robis/web/features/chat/room-tabs.ts';
import { MESSAGE_MENU_KEYS, stageOf, tipShows } from '@robis/web/lib/tips.ts';

/**
 * The chat's rooms and the room view (UI review, finding 9): the open room
 * looks the most selected, a room with news only bold with a badge; the
 * wallpaper stays a few percent; the hint on a message's menu shows once,
 * then only on the first hover of a message, and its keys are always on
 * the list for keyboard and screen reader users.
 */
const read = (path: string) => readFileSync(join(import.meta.dir, '../frontend', path), 'utf8');

const rooms = [
  { id: 'r-general', name: 'general' },
  { id: 'r-sync', name: 'offline-sync' },
  { id: 'r-quiet', name: 'quiet' },
  { id: 'r-muted', name: 'muted' },
];
const tabs = roomTabs(
  rooms,
  new Map([
    ['r-sync', 4],
    ['r-muted', 2],
  ]),
  new Set(['r-muted']),
  'r-general',
  [],
);
const tab = (name: string) => {
  const found = tabs.find((each) => each.name === name);
  if (!found) throw new Error(name);
  return found;
};

describe('the open room against a room with news', () => {
  test('the open tab is filled with its name in content', () => {
    expect(tabInk(tab('general'))).toContain('bg-accent/15');
    expect(tabInk(tab('general'))).toContain('text-content');
  });

  test('a tab with news is bold, with no fill and no accent on its name', () => {
    const news = tabInk(tab('offline-sync'));
    expect(news).toContain('font-semibold');
    expect(news).not.toMatch(/(^|\s)bg-/);
    expect(news).not.toContain('accent');
  });

  test('quiet and muted tabs step down', () => {
    expect(tabInk(tab('quiet'))).toContain('text-muted');
    expect(tabInk(tab('muted'))).toContain('text-faint');
  });

  test('the list of rooms follows the same rule', () => {
    expect(railLook(tab('general')).row).toContain('bg-accent/15');
    const news = railLook(tab('offline-sync'));
    expect(news.row).not.toContain('accent');
    expect(news.mark).not.toContain('accent');
    expect(news.when).not.toContain('accent');
    expect(news.name).toContain('font-semibold');
  });

  test('both draw from the shared rule, and the badge still carries the count', () => {
    const tabsFile = read('features/chat/room-tabs.tsx');
    expect(tabsFile).toContain('tabInk(tab)');
    expect(tabsFile).toContain('<Badge tab={tab} />');
    expect(read('features/chat/room-rail.tsx')).toContain('railLook(tab)');
  });
});

describe('the hint on a message’s menu', () => {
  test('a stored stage reads back, anything unknown as never shown', () => {
    expect(stageOf(null)).toBe('fresh');
    expect(stageOf('shown')).toBe('shown');
    expect(stageOf('1')).toBe('seen');
    expect(stageOf('something else')).toBe('fresh');
  });

  test('in full the first time, then only as a reminder on hover, then never', () => {
    expect(tipShows('fresh', false)).toBe('full');
    expect(tipShows('shown', false)).toBeNull();
    expect(tipShows('shown', true)).toBe('reminder');
    expect(tipShows('seen', true)).toBeNull();
  });

  test('the reminder floats over the list, so nothing moves, and goes by itself', () => {
    const menu = read('features/chat/message-menu.tsx');
    expect(menu).toContain('markTipShown(');
    expect(menu).toContain("closest('[data-message-row]')");
    expect(menu).toContain("event.pointerType !== 'mouse'");
    expect(menu).toContain('relative h-0');
    expect(menu).toContain('REMINDER_MS');
  });

  test('the keys are on both lists of messages, with the hint as their description', () => {
    expect(MESSAGE_MENU_KEYS).toBe('Shift+F10 ContextMenu');
    const menu = read('features/chat/message-menu.tsx');
    expect(menu).toContain("'aria-keyshortcuts': MESSAGE_MENU_KEYS");
    expect(menu).toContain("t('chat.tip.pointer')");
    for (const list of [
      'features/chat/message-list.tsx',
      'features/direct/direct-transcript.tsx',
    ]) {
      expect(read(list)).toContain('<ol {...menuKeys.list}>');
      expect(read(list)).toContain('{menuKeys.note}');
    }
  });
});
