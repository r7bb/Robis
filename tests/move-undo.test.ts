import { describe, expect, test } from 'bun:test';
import {
  changeSaying,
  isUndoKey,
  priorityChange,
  undoable,
} from '@robis/web/features/board/move-undo.ts';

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

describe('a priority changed, offered back', () => {
  const card = { id: 'i1', key: 'WR-6', priority: 'HIGH' } as const;

  test('remembers what it was, to put back', () => {
    expect(priorityChange(card, 'URGENT')).toEqual({
      kind: 'priority',
      id: 'i1',
      key: 'WR-6',
      to: 'URGENT',
      back: 'HIGH',
    });
  });

  test('choosing the priority it has already is no change, and nothing to undo', () => {
    expect(priorityChange(card, 'HIGH')).toBeNull();
  });
});

describe('what the undo note says', () => {
  const names = {
    status: (s: string) => s.toLowerCase(),
    priority: (p: string) => p.toLowerCase(),
  };

  test('a move says where to', () => {
    const move = {
      id: 'i1',
      key: 'WR-6',
      to: 'DONE',
      back: { status: 'TODO', position: 'a' },
    } as const;
    expect(changeSaying(move, names)).toBe('Moved WR-6 to done');
  });

  test('a priority says what it is now', () => {
    expect(
      changeSaying({ kind: 'priority', id: 'i1', key: 'WR-6', to: 'URGENT', back: 'LOW' }, names),
    ).toBe('WR-6 is now urgent');
  });
});
