import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A room drawn as chat apps on the web draw one: an author's face beside
 * the first bubble of their run, level with their name and the bubble's
 * point; a day label with room above and below it; and on a wide Chat
 * page, every room listed down the left beside the open conversation.
 */
const read = (path: string) => readFileSync(join(import.meta.dir, '../frontend', path), 'utf8');
const bubble = read('features/chat/bubble.tsx');
const list = read('features/chat/message-list.tsx');
const rail = read('features/chat/room-rail.tsx');
const body = read('features/workspace/chat-body.tsx');
const screen = read('features/workspace/chat-screen.tsx');
const sidebar = read('lib/sidebar-nav.ts');

describe('a run of bubbles', () => {
  test('the face sits by the first bubble, at its top, with the name and the point', () => {
    expect(bubble).toContain('shown={first}');
    expect(bubble).toMatch(/inline-flex w-8 shrink-0 self-start/);
    expect(bubble).not.toContain('lastOfRun');
  });

  test('the day label has room above and below, so it never touches a bubble', () => {
    const separator = list.slice(list.indexOf('export function DaySeparator'));
    expect(separator).toMatch(/sticky top-0 z-10 flex justify-center py-3/);
  });
});

describe('the Chat page on a wide screen', () => {
  test('lists every room down the left, each with its last message and what waits', () => {
    expect(rail).toContain('export function RoomRail');
    expect(rail).toContain("aria-label={t('chat.rooms')}");
    expect(read('lib/i18n/messages/en.ts')).toContain("'chat.rooms': 'Rooms'");
    expect(rail).toMatch(/hidden[^"]*lg:flex/);
    expect(rail).toContain('useLatestMessage');
    expect(rail).toContain('previewOf(');
    expect(rail).toContain("'ArrowDown'");
    expect(rail).toContain('aria-current');
  });

  test('the list is one stop on Tab, the open room, so the conversation is a key away', () => {
    expect(rail).toContain('tabIndex={stop ? 0 : -1}');
    expect(rail).toContain('tabs.find((each) => each.here)?.id ?? tabs[0]?.id');
  });

  test('the open room is named at the top of the conversation in place of the tabs', () => {
    expect(body).toContain('rail?: boolean');
    expect(body).toMatch(/rail \? 'lg:hidden' : ''/);
    expect(body).toContain('<RoomRail');
    expect(screen).toContain('rail');
  });

  test('once the width is known, only the layout shown is drawn', () => {
    expect(body).toContain('const wide = useWide();');
    expect(body).toContain('const showRail = rail && wide !== false;');
    expect(body).toContain('const showTabs = !rail || wide !== true;');
    const wideHook = read('lib/use-wide.ts');
    expect(wideHook).toContain("'(min-width: 1024px)'");
    expect(wideHook).toContain("removeEventListener('change'");
  });

  test('the sidebar leads to it', () => {
    expect(sidebar).toContain("{ path: 'chat', label: 'nav.chat' }");
    expect(read('lib/i18n/messages/en.ts')).toContain("'nav.chat': 'Chat'");
    expect(read('lib/i18n/messages/es.ts')).toContain("'nav.chat': 'Chat'");
  });
});

describe('finding a room on the Chat page', () => {
  const rail = readFileSync(
    join(import.meta.dir, '../frontend/features/chat/room-rail.tsx'),
    'utf8',
  );

  test('a labelled box narrows the list, says when nothing matches, and empties on a pick', () => {
    expect(rail).toContain("aria-label={t('chat.findRoom')}");
    expect(read('lib/i18n/messages/en.ts')).toContain("'chat.findRoom': 'Find a room'");
    expect(rail).toContain('const tabs = roomsMatching(all, find);');
    expect(rail).toContain("t('chat.noRoomMatches'");
    expect(read('lib/i18n/messages/en.ts')).toContain('No room matches “{query}”.');
    expect(rail).toMatch(/const pick = \(id: string\) => \{\s*setFind\(''\);/);
  });

  test('Down goes into the list, Enter opens the first match, Escape empties the box', () => {
    expect(rail).toContain("event.key === 'ArrowDown'");
    expect(rail).toContain("event.key === 'Enter'");
    expect(rail).toContain("event.key === 'Escape' && value");
  });
});

describe('an empty room', () => {
  test('says so in a small card in the middle, not a band across the whole conversation', () => {
    expect(list).toMatch(
      /<div className="mx-auto max-w-md pt-8">\s*<EmptyView view="messages" \/>/,
    );
  });
});

describe('the conversation column', () => {
  const direct = read('features/direct/direct-transcript.tsx');

  test('keeps a margin that grows with its width, so bubbles do not run to the edges', () => {
    expect(list).toContain('px-2 py-3 sm:px-[max(0.75rem,5%)]');
    expect(direct).toContain('px-2 py-3 sm:px-[max(0.75rem,5%)]');
  });
});
