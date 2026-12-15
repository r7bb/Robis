import { describe, expect, test } from 'bun:test';
import { isDismissKey, isSnoozeKey, isUndoKey, listStep } from '@robis/web/lib/list-keys.ts';

/** Moving through a list by keyboard (the inbox, search), as Linear has it: no React, so tested alone. */

describe('moving through the inbox', () => {
  test('down and up, or J and K, go to the next and the one before, stopping at the ends', () => {
    expect(listStep('ArrowDown', 0, 3)).toBe(1);
    expect(listStep('j', 1, 3)).toBe(2);
    expect(listStep('ArrowDown', 2, 3)).toBe(2);
    expect(listStep('ArrowUp', 2, 3)).toBe(1);
    expect(listStep('k', 0, 3)).toBe(0);
  });

  test('Home and End go to the first and the last', () => {
    expect(listStep('Home', 2, 3)).toBe(0);
    expect(listStep('End', 0, 3)).toBe(2);
  });

  test('from outside the list (the tabs), down goes to the first', () => {
    expect(listStep('ArrowDown', -1, 3)).toBe(0);
  });

  test('another key, or an empty list: nothing', () => {
    expect(listStep('x', 0, 3)).toBeNull();
    expect(listStep('ArrowDown', 0, 0)).toBeNull();
  });

  test('H, either case, snoozes the entry in hand', () => {
    expect(isSnoozeKey('h')).toBe(true);
    expect(isSnoozeKey('H')).toBe(true);
    expect(isSnoozeKey('j')).toBe(false);
  });

  test('E, Delete or Backspace marks it done', () => {
    expect(isDismissKey('e')).toBe(true);
    expect(isDismissKey('E')).toBe(true);
    expect(isDismissKey('Delete')).toBe(true);
    expect(isDismissKey('Backspace')).toBe(true);
    expect(isDismissKey('d')).toBe(false);
  });

  test('Z, either case, takes back what was just done', () => {
    expect(isUndoKey('z')).toBe(true);
    expect(isUndoKey('Z')).toBe(true);
    expect(isUndoKey('e')).toBe(false);
  });
});
