import { describe, expect, test } from 'bun:test';
import { isUndoKey, undoable } from '@robis/web/features/board/move-undo.ts';

const key = (over: Partial<Parameters<typeof isUndoKey>[0]>) => ({
  key: 'z',
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...over,
});

describe('the key that undoes a move', () => {
  test('Command-Z or Control-Z, either case', () => {
    expect(isUndoKey(key({ metaKey: true }), false)).toBe(true);
    expect(isUndoKey(key({ ctrlKey: true, key: 'Z' }), false)).toBe(true);
  });

  test('not with Shift (redo) or Alt, not Z alone, and never while typing in a field', () => {
    expect(isUndoKey(key({ metaKey: true, shiftKey: true }), false)).toBe(false);
    expect(isUndoKey(key({ ctrlKey: true, altKey: true }), false)).toBe(false);
    expect(isUndoKey(key({}), false)).toBe(false);
    expect(isUndoKey(key({ metaKey: true }), true)).toBe(false);
  });
});

describe('which moves are offered to undo', () => {
  test('a move to another column, not a move within one', () => {
    expect(undoable('TODO', 'DONE')).toBe(true);
    expect(undoable('TODO', 'TODO')).toBe(false);
  });
});
