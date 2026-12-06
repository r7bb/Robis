import { describe, expect, test } from 'bun:test';
import {
  CAPTURE_TITLE_MAX,
  captureTitle,
  isCaptureKey,
  startingBoard,
} from '@robis/web/features/capture/capture.ts';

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
