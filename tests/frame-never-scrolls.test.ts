import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');

/*
 * 2026-12-28: the chat page slid up and left empty space below it. An
 * element's scrollIntoView scrolls every box around it that can scroll,
 * and a box with `overflow: hidden` can be scrolled by code even though a
 * person cannot scroll it. The app's frame was such a box, so bringing a
 * message or a field into view could move the whole frame.
 */
describe('the app’s frame never scrolls', () => {
  test('the frame clips instead of hiding, so nothing can scroll it', () => {
    const frame = read('frontend/features/workspace/workspace-frame.tsx');
    expect(frame).toContain('className="flex h-dvh flex-col overflow-clip bg-surface"');
    expect(frame).not.toContain('flex h-dvh flex-col overflow-hidden');
  });

  test('a conversation and Sapha’s panel scroll only their own list', () => {
    for (const file of [
      'frontend/features/chat/message-list.tsx',
      'frontend/features/sapha/panel/sapha-panel.tsx',
    ]) {
      expect(read(file), file).not.toContain('scrollIntoView');
    }
  });
});

/*
 * 2026-12-28: in the chat panel beside a board, a message's actions (shown
 * while one is focused from the keyboard) were wider than the panel, so the
 * conversation could always be scrolled sideways and tabbing to Copy link
 * moved it off its messages. They now stay inside the message's row,
 * taking a second line where the row is narrow.
 */
describe('a message’s actions stay inside its row', () => {
  test('the bar wraps within the row instead of running past it', () => {
    const row = read('frontend/features/chat/message-row.tsx');
    const bar = row.slice(row.indexOf('className={`pointer-events-none absolute top-0 z-10'));
    const classes = bar.slice(0, bar.indexOf('`}'));
    expect(classes).toContain('max-w-[calc(100%-0.5rem)]');
    expect(classes).toContain('flex-wrap');
    expect(classes).not.toMatch(/(^|\s)whitespace-nowrap/);
  });
});
