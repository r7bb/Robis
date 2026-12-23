import { describe, expect, test } from 'bun:test';
import { columnsClass } from '@robis/web/features/board/board-classes.ts';
import { OPEN_WIDTH } from '@robis/web/features/board/folded-columns.ts';

const wide = (classes: string) =>
  classes
    .split(/\s+/)
    .filter((name) => name.startsWith('md:'))
    .map((name) => name.slice(3));

describe('the row of board columns on a wider screen', () => {
  test('scrolls sideways within itself, so a column the chat panel leaves no room for is reached, not cut off', () => {
    for (const carrying of [false, true]) {
      const all = columnsClass(carrying).split(/\s+/);
      expect(all).toContain('overflow-x-auto');
      expect(wide(columnsClass(carrying)).filter((name) => name.startsWith('overflow'))).toEqual(
        [],
      );
    }
  });

  test('leaves room above and below the cards, so a lifted card and its shadow are not clipped', () => {
    const classes = wide(columnsClass(false));
    expect(classes.some((name) => /^(pt|py|pb)-/.test(name) && name !== 'pb-0')).toBe(true);
  });
});

describe('how narrow a column may get', () => {
  const REM = 16;
  const CHAT_PANEL = 480;
  const SIDEBAR = 224;
  const PAGE_PADDING = 48;
  const GAP = 12;

  test('four columns fit beside the open chat panel on a 1440 pixel wide screen', () => {
    const least = Number(/minmax\(([\d.]+)rem/.exec(OPEN_WIDTH)?.[1]) * REM;
    const room = 1440 - CHAT_PANEL - SIDEBAR - PAGE_PADDING;
    expect(least * 4 + GAP * 3).toBeLessThanOrEqual(room);
  });

  test('a board with no columns folded uses the same least width as one with some folded', () => {
    expect(columnsClass(false)).toContain(`md:auto-cols-[${OPEN_WIDTH.replace(' ', '')}]`);
  });
});
