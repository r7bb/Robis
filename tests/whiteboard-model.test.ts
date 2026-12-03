import { describe, expect, test } from 'bun:test';
import { keyAction } from '@robis/web/features/whiteboard/board-keys.ts';
import {
  arrowEnds,
  arrowHead,
  boardText,
  fitted,
  isShape,
  MAX_SHAPES,
  MAX_ZOOM,
  MIN_H,
  MIN_W,
  moved,
  newArrow,
  newShape,
  readShapes,
  removalOf,
  resized,
  type Shape,
  shapeAt,
  toBoard,
  topZ,
  withText,
  zoomedAt,
} from '@robis/web/features/whiteboard/whiteboard-model.ts';

/**
 * The whiteboard's shapes as plain data: placed, moved and sized on the
 * board, read back from a map any editor can write, and turned into the
 * words a search finds.
 */

const note = (id: string, x: number, y: number, text = '', z = 1): Shape =>
  withText({ ...newShape('note', { x: 0, y: 0 }, id, z, 'yellow'), x, y }, text);

describe('shapes', () => {
  test('a new shape is centred where it was placed, with its kind’s size', () => {
    const shape = newShape('note', { x: 100, y: 100 }, 'a', 1, 'yellow');
    expect(shape).toMatchObject({ x: 20, y: 40, w: 160, h: 120, text: '', from: null });
  });

  test('moved and resized return a new shape; never smaller than the least size', () => {
    const shape = note('a', 0, 0);
    const there = moved(shape, 10.4, -5.6);
    expect(there).toMatchObject({ x: 10, y: -6 });
    expect(shape.x).toBe(0);
    expect(resized(shape, 5, 5)).toMatchObject({ w: MIN_W, h: MIN_H });
  });

  test('a picked-up shape goes on top', () => {
    expect(topZ([note('a', 0, 0, '', 3), note('b', 0, 0, '', 7)])).toBe(8);
    expect(topZ([])).toBe(1);
  });
});

describe('reading the shared map', () => {
  test('a malformed entry from another editor is left out, not drawn', () => {
    const good = note('a', 0, 0, 'Plan');
    expect(isShape(good)).toBe(true);
    expect(isShape({ ...good, kind: 'script' })).toBe(false);
    expect(isShape({ ...good, x: Number.NaN })).toBe(false);
    expect(isShape({ ...good, colour: 'url(evil)' })).toBe(false);
    expect(isShape({ ...good, text: 'x'.repeat(501) })).toBe(false);
    expect(readShapes([good, null, 'note', { id: 'b' }])).toEqual([good]);
  });

  test('a board flooded by another editor draws only so many shapes', () => {
    const flood = Array.from({ length: MAX_SHAPES + 500 }, (_, i) => note(`n${i}`, i, 0));
    expect(readShapes(flood)).toHaveLength(MAX_SHAPES);
    expect(fitted(readShapes(flood), 800, 600).zoom).toBeGreaterThan(0);
  });

  test('bottom first, and an arrow whose end was deleted goes with it', () => {
    const a = note('a', 0, 0, '', 2);
    const b = note('b', 300, 0, '', 1);
    const tie = newArrow('t', 'a', 'b', 3, 'grey');
    const loose = newArrow('l', 'a', 'gone', 4, 'grey');
    expect(readShapes([a, tie, b, loose]).map((s) => s.id)).toEqual(['b', 'a', 't']);
  });

  test('deleting a shape takes the arrows tied to it', () => {
    const shapes = [note('a', 0, 0), note('b', 300, 0), newArrow('t', 'a', 'b', 3, 'grey')];
    expect(removalOf(shapes, 'b')).toEqual(['b', 't']);
    expect(removalOf(shapes, 't')).toEqual(['t']);
  });
});

describe('the board’s words', () => {
  test('top to bottom, left to right, one shape a line; empty shapes and arrows skipped', () => {
    const shapes = [
      note('c', 0, 200, 'Ship it'),
      note('b', 300, 0, 'Second'),
      note('a', 0, 0, ' First '),
      note('e', 0, 100, '   '),
      newArrow('t', 'a', 'b', 9, 'grey'),
    ];
    expect(boardText(shapes)).toBe('First\nSecond\nShip it');
  });
});

describe('arrows', () => {
  test('an arrow runs edge to edge between its shapes, not centre to centre', () => {
    const a = { ...note('a', 0, 0), w: 100, h: 100 };
    const b = { ...note('b', 300, 0), w: 100, h: 100 };
    expect(arrowEnds(a, b)).toEqual({ start: { x: 100, y: 50 }, end: { x: 300, y: 50 } });
  });

  test('the head sits on the end and points along the line', () => {
    const [tip, left, right] = arrowHead({ x: 0, y: 0 }, { x: 100, y: 0 }, 10);
    expect(tip).toEqual({ x: 100, y: 0 });
    expect(left.x).toBeLessThan(100);
    expect(right.x).toBeCloseTo(left.x);
    expect(left.y).toBeCloseTo(-right.y);
  });
});

describe('what is under the pointer', () => {
  test('the topmost shape at a point; arrows and empty board are not hits', () => {
    const low = note('low', 0, 0, '', 1);
    const high = note('high', 50, 50, '', 2);
    const shapes = readShapes([low, high, newArrow('t', 'low', 'high', 3, 'grey')]);
    expect(shapeAt(shapes, { x: 60, y: 60 })?.id).toBe('high');
    expect(shapeAt(shapes, { x: 10, y: 10 })?.id).toBe('low');
    expect(shapeAt(shapes, { x: 900, y: 900 })).toBeNull();
  });
});

describe('the view', () => {
  test('a screen point maps onto the board through pan and zoom', () => {
    expect(toBoard({ x: 100, y: 50, zoom: 2 }, { x: 300, y: 250 })).toEqual({ x: 100, y: 100 });
  });

  test('zooming keeps the point under the pointer still, within the limits', () => {
    const view = { x: 0, y: 0, zoom: 1 };
    const at = { x: 200, y: 100 };
    const closer = zoomedAt(view, 2, at);
    expect(toBoard(closer, at)).toEqual(toBoard(view, at));
    expect(zoomedAt(view, 100, at).zoom).toBe(MAX_ZOOM);
  });

  test('fit shows every shape, and never zooms past 1:1', () => {
    const view = fitted([note('a', 0, 0), note('b', 2000, 1000)], 800, 600);
    expect(view.zoom).toBeLessThan(1);
    const topLeft = toBoard(view, { x: 0, y: 0 });
    const bottomRight = toBoard(view, { x: 800, y: 600 });
    expect(topLeft.x).toBeLessThanOrEqual(0);
    expect(bottomRight.x).toBeGreaterThanOrEqual(2160);
    expect(fitted([note('a', 0, 0)], 800, 600).zoom).toBe(1);
  });
});

describe('the keyboard', () => {
  const press = (
    key: string,
    mods: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey', boolean>> = {},
  ) => keyAction({ key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods });

  test('letters pick tools, arrows nudge (further with Shift), Delete removes', () => {
    expect(press('n')).toEqual({ type: 'tool', tool: 'note' });
    expect(press('A')).toEqual({ type: 'tool', tool: 'arrow' });
    expect(press('ArrowLeft')).toEqual({ type: 'nudge', dx: -8, dy: 0 });
    expect(press('ArrowDown', { shiftKey: true })).toEqual({ type: 'nudge', dx: 0, dy: 40 });
    expect(press('Backspace')).toEqual({ type: 'delete' });
    expect(press(']')).toEqual({ type: 'cycle', step: 1 });
  });

  test('keys held with Cmd, Ctrl or Alt are the browser’s', () => {
    expect(press('n', { metaKey: true })).toBeNull();
    expect(press('0', { ctrlKey: true })).toBeNull();
    expect(press('q')).toBeNull();
  });
});
