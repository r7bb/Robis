import { describe, expect, test } from 'bun:test';
import {
  CAPTURE_TITLE_MAX,
  captureTitle,
  isCaptureKey,
  readCapture,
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

describe('a priority typed with the title', () => {
  test('!urgent, !high, !medium or !low, anywhere, taken out of the title', () => {
    expect(readCapture('Fix the lift !high')).toEqual({ title: 'Fix the lift', priority: 'HIGH' });
    expect(readCapture('!urgent server down')).toEqual({
      title: 'server down',
      priority: 'URGENT',
    });
    expect(readCapture('Tidy the  !LOW  docs')).toEqual({
      title: 'Tidy the docs',
      priority: 'LOW',
    });
    expect(readCapture('Plan !med Q3')).toEqual({ title: 'Plan Q3', priority: 'MEDIUM' });
  });

  test('without one, or with a word that only looks like one, the title is as typed', () => {
    expect(readCapture('Fix the lift')).toEqual({ title: 'Fix the lift', priority: null });
    expect(readCapture('Say hi!high')).toEqual({ title: 'Say hi!high', priority: null });
    expect(readCapture('Wow! great')).toEqual({ title: 'Wow! great', priority: null });
  });

  test('the last one typed wins, and a title of nothing but the token stays empty', () => {
    expect(readCapture('Bug !low !high')).toEqual({ title: 'Bug', priority: 'HIGH' });
    expect(readCapture('!high')).toEqual({ title: '', priority: 'HIGH' });
  });
});
