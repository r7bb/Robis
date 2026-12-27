import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pageShortcutsFor } from '@robis/web/features/calendar/calendar-keys.ts';
import {
  chatOpenIn,
  chatPlace,
  chooseIn,
  defaultChatWidth,
  NOTHING_KEPT,
  readKeptChatPanel,
  writeKeptChatPanel,
} from '@robis/web/features/workspace/chat-panel-model.ts';

/**
 * The chat panel opens by itself only beside the work (a board, an issue),
 * starts narrow below a 1600px window, and a person's own choice on this
 * device wins over either.
 */

const ws = 'w1';

describe('where the panel opens by itself', () => {
  test('beside a board, an issue, or the workspace’s own address, which opens a board', () => {
    expect(chatPlace('/workspaces/w1', ws)).toBe('work');
    expect(chatPlace('/workspaces/w1/projects/p1', ws)).toBe('work');
    expect(chatPlace('/workspaces/w1/projects/p1/import', ws)).toBe('work');
    expect(chatPlace('/workspaces/w1/issues/i1', ws)).toBe('work');
  });

  test('not beside Insights, the Inbox, the Feed or any other page', () => {
    for (const page of ['insights', 'inbox', 'feed', 'meetings', 'settings', 'people/u1']) {
      expect(chatPlace(`/workspaces/w1/${page}`, ws)).toBe('other');
    }
  });

  test('so Insights opens with the panel shut, and a board with it open, until a person chooses', () => {
    expect(chatOpenIn(NOTHING_KEPT, 'other')).toBe(false);
    expect(chatOpenIn(NOTHING_KEPT, 'work')).toBe(true);
  });

  test('a choice made in one kind of place is kept for it, and leaves the other as it was', () => {
    const shutOnBoard = chooseIn(NOTHING_KEPT, 'work', false);
    expect(chatOpenIn(shutOnBoard, 'work')).toBe(false);
    expect(chatOpenIn(shutOnBoard, 'other')).toBe(false);
    const openOnInsights = chooseIn(NOTHING_KEPT, 'other', true);
    expect(chatOpenIn(openOnInsights, 'other')).toBe(true);
    expect(chatOpenIn(openOnInsights, 'work')).toBe(true);
  });
});

describe('the width it starts at', () => {
  test('360 below a 1600px window, 480 from it', () => {
    expect(defaultChatWidth(1280)).toBe(360);
    expect(defaultChatWidth(1440)).toBe(360);
    expect(defaultChatWidth(1599)).toBe(360);
    expect(defaultChatWidth(1600)).toBe(480);
    expect(defaultChatWidth(1920)).toBe(480);
  });
});

describe('what this device kept', () => {
  test('nothing, or something unreadable, is no choice', () => {
    expect(readKeptChatPanel(null)).toEqual(NOTHING_KEPT);
    expect(readKeptChatPanel('not json')).toEqual(NOTHING_KEPT);
    expect(readKeptChatPanel('[1,2]')).toEqual({ work: null, other: null, width: null });
  });

  test('an entry from before: open was written on every visit, so it is no choice; shut was', () => {
    expect(readKeptChatPanel(JSON.stringify({ open: true, width: 480 }))).toEqual(NOTHING_KEPT);
    expect(readKeptChatPanel(JSON.stringify({ open: false, width: 480 }))).toEqual({
      work: false,
      other: false,
      width: null,
    });
  });

  test('an old width counts only when it was dragged, not one of the old defaults', () => {
    for (const width of [360, 432, 480]) {
      expect(readKeptChatPanel(JSON.stringify({ open: true, width })).width).toBeNull();
    }
    expect(readKeptChatPanel(JSON.stringify({ open: true, width: 520 })).width).toBe(520);
  });

  test('reads back what it wrote', () => {
    const kept = { work: true, other: false, width: 410 };
    expect(readKeptChatPanel(writeKeptChatPanel(kept))).toEqual(kept);
    expect(readKeptChatPanel(writeKeptChatPanel(NOTHING_KEPT))).toEqual(NOTHING_KEPT);
  });
});

describe('a board beside the open panel', () => {
  const frame = readFileSync(
    join(import.meta.dir, '../frontend/features/workspace/workspace-frame.tsx'),
    'utf8',
  );
  const css = readFileSync(
    join(import.meta.dir, '../frontend/features/workspace/chat-beside.css'),
    'utf8',
  );

  test('is marked on the frame only while the panel sits beside the page', () => {
    expect(frame).toContain('data-chat-beside');
    expect(frame).toContain("import './chat-beside.css';");
    expect(frame).toContain('chat.open && !chat.overlay && !focus.on && sheetChat');
  });

  test('shares the room among columns of cards and lets empty columns narrow to their heading', () => {
    expect(css).toContain('flex: 1 1 0;');
    expect(css).toMatch(
      /\.board-column:not\(:has\(\.board-card\)\)\s*\{[^}]*flex: 0 0 9\.5rem;\s*min-width: 0;/,
    );
    expect(css).toMatch(
      /\.board-column:has\(\[data-folded\]\)\s*\{[^}]*flex: 0 0 3rem;\s*min-width: 0;/,
    );
    expect(css).toContain('@media (min-width: 1024px)');
  });

  test('four columns of cards fit beside the panel at 1440 wide (UI review 2, finding C)', () => {
    // 1440, less the sidebar (224), the panel as it opens there (360) and the board's padding (48).
    const room = 1440 - 224 - defaultChatWidth(1440) - 48;
    const card = Number(/min-width: calc\((\d+)px \+ 1rem \+ 2px\)/.exec(css)?.[1]);
    const column = card + 16 + 2;
    // With room to spare for a scroll bar that takes space (15px), and the gaps (12px).
    expect(column * 4 + 12 * 3 + 15).toBeLessThanOrEqual(room);
    // And still a card a title reads on.
    expect(card).toBeGreaterThanOrEqual(160);
  });
});

describe('the calendar’s keys', () => {
  test('still listed on the calendar, now a view inside Meetings', () => {
    expect(pageShortcutsFor('/workspaces/w1/meetings/calendar')?.title).toBe('On the calendar');
  });
});
