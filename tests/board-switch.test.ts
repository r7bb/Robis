import { describe, expect, test } from 'bun:test';
import { BOARDS_SHOWN, boardAt, boardsToSwitch } from '@robis/web/lib/board-switch.ts';

const board = (id: string, archived = false) => ({ id, name: `Board ${id}`, archived });

describe('the boards a held Boards tab offers', () => {
  test('the open boards, in their order, with the one showing marked', () => {
    expect(boardsToSwitch([board('a'), board('b', true), board('c')], 'c')).toEqual([
      { id: 'a', name: 'Board a', current: false },
      { id: 'c', name: 'Board c', current: true },
    ]);
  });

  test('none marked when no board is showing', () => {
    expect(boardsToSwitch([board('a')], null)).toEqual([
      { id: 'a', name: 'Board a', current: false },
    ]);
  });

  test('a long list is cut, keeping the one showing even when it falls past the cut', () => {
    const many = Array.from({ length: BOARDS_SHOWN + 5 }, (_, at) => board(`b${at}`));
    const last = `b${BOARDS_SHOWN + 4}`;
    const offered = boardsToSwitch(many, last);
    expect(offered).toHaveLength(BOARDS_SHOWN);
    expect(offered.at(-1)).toEqual({ id: last, name: `Board ${last}`, current: true });
  });
});

describe('the board a page shows', () => {
  test('a board, or a page inside it, is that board', () => {
    expect(boardAt('/workspaces/w1/projects/p1', 'w1')).toBe('p1');
    expect(boardAt('/workspaces/w1/projects/p1/settings', 'w1')).toBe('p1');
  });

  test('anywhere else, none', () => {
    expect(boardAt('/workspaces/w1/feed', 'w1')).toBeNull();
    expect(boardAt('/workspaces/w2/projects/p1', 'w1')).toBeNull();
  });
});
