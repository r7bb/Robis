import { describe, expect, test } from 'bun:test';
import {
  fitCount,
  menuLabel,
  placeMenu,
  shownActions,
  stepMenu,
} from '@robis/web/lib/overflow-fit.ts';

describe('how many actions fit in a row', () => {
  test('all of them when there is room, with no More', () => {
    expect(fitCount([40, 50, 60], 200, 4, 32)).toBe(3);
  });

  test('as many from the start as leave room for More', () => {
    // 40 + 4 + 50 + 4 + 32 = 130 fits in 140; adding the 60 would not.
    expect(fitCount([40, 50, 60], 140, 4, 32)).toBe(2);
  });

  test('none when even the first will not fit beside More', () => {
    expect(fitCount([80, 50], 60, 4, 32)).toBe(0);
  });

  test('an action that draws nothing takes no room', () => {
    expect(fitCount([40, 0, 50], 98, 4, 32)).toBe(3);
  });
});

describe('a row that shows only some of its actions', () => {
  const rules = { gap: 4, moreWidth: 30, atMost: 3, pinned: 0 };

  test('shows at most its share, with the rest in More, however wide the row', () => {
    expect(shownActions([40, 50, 60, 70, 80], 1000, rules)).toEqual({ shown: 3, folded: true });
  });

  test('keeps room for More before its share, as More is there anyway', () => {
    // 40 + 4 + 50 + 4 + 60 = 158; with More and its gap, 192 is needed.
    expect(shownActions([40, 50, 60, 70], 191, rules)).toEqual({ shown: 2, folded: true });
    expect(shownActions([40, 50, 60, 70], 192, rules)).toEqual({ shown: 3, folded: true });
  });

  test('needs no More when nothing past its share draws', () => {
    expect(shownActions([40, 50, 60, 0, 0], 1000, rules)).toEqual({ shown: 3, folded: false });
  });

  test('never folds a pinned action, even without the room', () => {
    expect(shownActions([40, 50, 60, 70], 20, { ...rules, pinned: 2 })).toEqual({
      shown: 2,
      folded: true,
    });
  });

  test('with no share set, folds only what does not fit', () => {
    const open = { ...rules, atMost: Number.POSITIVE_INFINITY };
    expect(shownActions([40, 50, 60], 200, open)).toEqual({ shown: 3, folded: false });
    expect(shownActions([40, 50, 60], 140, open)).toEqual({ shown: 2, folded: true });
  });
});

describe('what a hidden action is called in More', () => {
  test('its words when it has some', () => {
    expect(menuLabel('  Copy\n  branch ', 'ignored', null)).toBe('Copy branch');
  });

  test('its name when it shows only a mark', () => {
    expect(menuLabel('×', 'Close the issue', 'Close (Esc)')).toBe('Close the issue');
    expect(menuLabel('', null, 'Delete')).toBe('Delete');
  });

  test('nothing when there is nothing to call it', () => {
    expect(menuLabel('', null, null)).toBe('');
  });
});

describe('moving through a menu by keyboard', () => {
  test('down and up go round, Home and End to either end', () => {
    expect(stepMenu(0, 'ArrowDown', 3)).toBe(1);
    expect(stepMenu(2, 'ArrowDown', 3)).toBe(0);
    expect(stepMenu(0, 'ArrowUp', 3)).toBe(2);
    expect(stepMenu(1, 'Home', 3)).toBe(0);
    expect(stepMenu(1, 'End', 3)).toBe(2);
  });

  test('any other key is not a move', () => {
    expect(stepMenu(1, 'x', 3)).toBeUndefined();
  });
});

describe('where a menu opens', () => {
  const viewport = { width: 400, height: 300 };
  const size = { width: 160, height: 120 };

  test('at the pointer when it fits', () => {
    expect(placeMenu({ x: 50, y: 40 }, size, viewport)).toEqual({ left: 50, top: 40 });
  });

  test('to the left and above when it would run off the right or the bottom, just off the pointer', () => {
    expect(placeMenu({ x: 380, y: 280 }, size, viewport)).toEqual({ left: 218, top: 158 });
  });

  test('always inside the window, even when it is bigger than the room either side', () => {
    expect(placeMenu({ x: 100, y: 150 }, { width: 160, height: 290 }, viewport)).toEqual({
      left: 100,
      top: 8,
    });
  });
});
