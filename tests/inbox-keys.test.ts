import { describe, expect, test } from 'bun:test';
import { inboxStep, isDismissKey } from '@robis/web/lib/inbox-keys.ts';

/** Moving through the inbox by keyboard, as Linear has it: no React, so tested alone. */

describe('moving through the inbox', () => {
  test('down and up, or J and K, go to the next and the one before, stopping at the ends', () => {
    expect(inboxStep('ArrowDown', 0, 3)).toBe(1);
    expect(inboxStep('j', 1, 3)).toBe(2);
    expect(inboxStep('ArrowDown', 2, 3)).toBe(2);
    expect(inboxStep('ArrowUp', 2, 3)).toBe(1);
    expect(inboxStep('k', 0, 3)).toBe(0);
  });

  test('Home and End go to the first and the last', () => {
    expect(inboxStep('Home', 2, 3)).toBe(0);
    expect(inboxStep('End', 0, 3)).toBe(2);
  });

  test('from outside the list (the tabs), down goes to the first', () => {
    expect(inboxStep('ArrowDown', -1, 3)).toBe(0);
  });

  test('another key, or an empty list: nothing', () => {
    expect(inboxStep('x', 0, 3)).toBeNull();
    expect(inboxStep('ArrowDown', 0, 0)).toBeNull();
  });

  test('Delete or Backspace dismisses', () => {
    expect(isDismissKey('Delete')).toBe(true);
    expect(isDismissKey('Backspace')).toBe(true);
    expect(isDismissKey('d')).toBe(false);
  });
});
