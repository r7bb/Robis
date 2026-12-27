import { describe, expect, test } from 'bun:test';
import {
  CAPTURE_TITLE_MAX,
  captureTitle,
  isCaptureKey,
  startingBoard,
  threadIssueStart,
} from '@robis/web/features/capture/capture.ts';
import { readPriority } from '@robis/web/features/capture/quick-add.ts';

const boards = [
  { id: 'a', archived: false },
  { id: 'b', archived: false },
  { id: 'old', archived: true },
];

describe('the board quick capture starts on', () => {
  test('the one asked for, then the last used, then the first', () => {
    expect(startingBoard(boards, 'b', 'a')).toBe('b');
    expect(startingBoard(boards, null, 'b')).toBe('b');
    expect(startingBoard(boards, null, null)).toBe('a');
  });

  test('never an archived or unknown board, and none when there is none', () => {
    expect(startingBoard(boards, 'old', null)).toBe('a');
    expect(startingBoard(boards, 'gone', 'old')).toBe('a');
    expect(startingBoard([{ id: 'old', archived: true }], null, null)).toBeNull();
  });
});

describe('the key that opens quick capture', () => {
  const key = (over: Partial<Parameters<typeof isCaptureKey>[0]>) => ({
    key: 'c',
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    ...over,
  });

  test('C alone', () => {
    expect(isCaptureKey(key({}))).toBe(true);
    expect(isCaptureKey(key({ key: 'C' }))).toBe(true);
  });

  test('not copy, not with any other modifier, not held down, not another key', () => {
    expect(isCaptureKey(key({ metaKey: true }))).toBe(false);
    expect(isCaptureKey(key({ ctrlKey: true }))).toBe(false);
    expect(isCaptureKey(key({ shiftKey: true }))).toBe(false);
    expect(isCaptureKey(key({ altKey: true }))).toBe(false);
    expect(isCaptureKey(key({ repeat: true }))).toBe(false);
    expect(isCaptureKey(key({ key: 'x' }))).toBe(false);
  });
});

describe('the title filed', () => {
  test('trimmed, cut to what the API takes, empty when only spaces', () => {
    expect(captureTitle('  Fix the lift  ')).toBe('Fix the lift');
    expect(captureTitle('x'.repeat(300))).toHaveLength(CAPTURE_TITLE_MAX);
    expect(captureTitle('   ')).toBe('');
  });
});

describe('a priority typed with the title', () => {
  test('!urgent, !high, !medium or !low, anywhere, taken out of the title', () => {
    expect(readPriority('Fix the lift !high')).toEqual({ title: 'Fix the lift', priority: 'HIGH' });
    expect(readPriority('!urgent server down')).toEqual({
      title: 'server down',
      priority: 'URGENT',
    });
    expect(readPriority('Tidy the  !LOW  docs')).toEqual({
      title: 'Tidy the docs',
      priority: 'LOW',
    });
    expect(readPriority('Plan !med Q3')).toEqual({ title: 'Plan Q3', priority: 'MEDIUM' });
  });

  test('without one, or with a word that only looks like one, the title is as typed', () => {
    expect(readPriority('Fix the lift')).toEqual({ title: 'Fix the lift', priority: null });
    expect(readPriority('Say hi!high')).toEqual({ title: 'Say hi!high', priority: null });
    expect(readPriority('Wow! great')).toEqual({ title: 'Wow! great', priority: null });
  });

  test('the last one typed wins, and a title of nothing but the token stays empty', () => {
    expect(readPriority('Bug !low !high')).toEqual({ title: 'Bug', priority: 'HIGH' });
    expect(readPriority('!high')).toEqual({ title: '', priority: 'HIGH' });
  });
});

describe('an issue made from a thread', () => {
  const url = 'https://robis.me/workspaces/w/spaces/threads/t';

  test('starts with the thread title and a description linking back', () => {
    const start = threadIssueStart('How do we  rotate keys?', url);
    expect(start.title).toBe('How do we rotate keys?');
    expect(start.description).toBe(`From the thread “How do we rotate keys?” in Spaces:\n${url}`);
    expect(start.from).toBe('the thread');
  });

  test('cuts a long title to what the API takes, keeping it whole in the description', () => {
    const long = 'x'.repeat(CAPTURE_TITLE_MAX + 40);
    const start = threadIssueStart(long, url);
    expect(start.title).toHaveLength(CAPTURE_TITLE_MAX);
    expect(start.description).toContain(long);
  });
});
