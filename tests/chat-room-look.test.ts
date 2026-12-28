import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { railLook, railRowName, tabInk } from '@robis/web/features/chat/room-look.ts';
import { roomTabs } from '@robis/web/features/chat/room-tabs.ts';
import { MESSAGE_MENU_KEYS, stageOf, tipShows } from '@robis/web/lib/tips.ts';

/**
 * The chat's rooms and the room view (UI review, finding 9): the open room
 * looks the most selected, a room with news only bold with a badge; the
 * hint on a message's menu never sits on the page: it floats up for a few
 * seconds the first time a mouse rests on a message (or once a room opens
 * on a touch screen), until the menu is first used or put away, and its
 * keys are always on the list for keyboard and screen reader users.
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

/**
 * Lighthouse on Chat (2026-12-28): the open room's time and preview were
 * `faint` on the selection tint, 4.1:1; and each row's name was only the
 * room and its state, so the preview a sighted person reads was not in it
 * (WCAG 2.5.3, label in name). The row's name now follows what it shows.
 */
describe('a row in the list of rooms, heard and seen', () => {
  test('the open room’s time, preview and muted name are never faint on the tint', () => {
    const open = railLook({ here: true, waiting: 0, muted: true });
    expect(open.when).not.toContain('text-faint');
    expect(open.line).not.toContain('text-faint');
    expect(open.name).not.toContain('text-faint');
    const quiet = railLook({ here: false, waiting: 0, muted: false });
    expect(quiet.line).toContain('text-faint');
  });

  test('the name says the room, when, the newest line, then the count and the rest of its state', () => {
    expect(railRowName(tab('general'), '10:47 AM', 'You: shipped it')).toBe(
      '#general, 10:47 AM, You: shipped it, open',
    );
    expect(railRowName(tab('offline-sync'), 'Yesterday', 'Ana: one more')).toBe(
      '#offline-sync, Yesterday, Ana: one more, 4 unread',
    );
    expect(railRowName(tab('muted'), '', 'Nothing yet')).toBe('#muted, Nothing yet, muted');
  });

  test('the list uses that name and keeps every part of the row in it', () => {
    const rail = read('features/chat/room-rail.tsx');
    expect(rail).toContain('aria-label={railRowName(tab, when, line)}');
  });

  test('the row’s parts are apart in its text, so a checker reads the same words the name has', () => {
    // A checker joins the text of the row's parts as written; without a space
    // between them "#relaunch" and "10:47" ran into one word. A space between
    // grid items takes no room on screen.
    const rail = read('features/chat/room-rail.tsx');
    const row = rail.slice(rail.indexOf('function RailRow('));
    expect(row.split("{' '}").length - 1).toBe(4);
  });
});

describe('the hint on a message’s menu', () => {
  test('a stored stage reads back; only use or Got it counts as done', () => {
    expect(stageOf(null)).toBe('fresh');
    // Shown before is not used: the hint may float up again.
    expect(stageOf('shown')).toBe('fresh');
    expect(stageOf('1')).toBe('seen');
    expect(stageOf('something else')).toBe('fresh');
  });

  test('only on its cue, and never again once the menu is used or put away', () => {
    expect(tipShows('fresh', false)).toBe(false);
    expect(tipShows('fresh', true)).toBe(true);
    expect(tipShows('seen', true)).toBe(false);
  });

  test('it floats over the list, so nothing moves, and goes by itself; no line sits above the box', () => {
    const menu = read('features/chat/message-menu.tsx');
    expect(menu).toContain("closest('[data-message-row]')");
    expect(menu).toContain("event.pointerType !== 'mouse'");
    expect(menu).toContain('relative h-0');
    expect(menu).toContain('REMINDER_MS');
    expect(menu).not.toContain('border-t border-line px-4');
    expect(menu).not.toContain('markTipShown(');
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
