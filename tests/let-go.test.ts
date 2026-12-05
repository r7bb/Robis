import { describe, expect, test } from 'bun:test';
import { LET_GO_TTL_MS, noteLetGo, takeLetGo } from '@robis/web/features/board/let-go.ts';

/*
 * A dropped card glides from where it was let go into its new place: the
 * board keeps that spot until the draw where the card has moved.
 */

describe('let go', () => {
  test('a move is played on the draw where the card moved, not before', () => {
    noteLetGo('a', { left: 10, top: 20 }, true, 0);
    expect(takeLetGo('a', false, 5)).toBeNull();
    expect(takeLetGo('a', true, 10)).toEqual({ left: 10, top: 20 });
  });

  test('it is played once', () => {
    noteLetGo('b', { left: 1, top: 2 }, true, 0);
    takeLetGo('b', true, 1);
    expect(takeLetGo('b', true, 2)).toBeNull();
  });

  test('let go beside its own place, it glides home on the next draw', () => {
    noteLetGo('c', { left: 3, top: 4 }, false, 0);
    expect(takeLetGo('c', false, 1)).toEqual({ left: 3, top: 4 });
  });

  test('one never drawn again soon is forgotten', () => {
    noteLetGo('d', { left: 0, top: 0 }, true, 0);
    expect(takeLetGo('d', true, LET_GO_TTL_MS + 1)).toBeNull();
    expect(takeLetGo('d', true, LET_GO_TTL_MS + 2)).toBeNull();
  });

  test('a card that was not let go has nothing to play', () => {
    expect(takeLetGo('never', true, 0)).toBeNull();
  });
});
