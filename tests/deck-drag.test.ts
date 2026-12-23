import { describe, expect, test } from 'bun:test';
import { dragIsClick, dragStarts } from '@robis/web/lib/deck-drag.ts';

/** A catch-up card dragged with a mouse or a pen, as a finger swipes it. */

const MOUSE = { pointerType: 'mouse', button: 0, isPrimary: true };
const CLEAR = { onControl: false, inSelection: false };

describe('when a press on the top card starts a drag', () => {
  test('the main button of a mouse, or a pen, on the card itself', () => {
    expect(dragStarts(MOUSE, CLEAR)).toBe(true);
    expect(dragStarts({ ...MOUSE, pointerType: 'pen' }, CLEAR)).toBe(true);
  });

  test('never a finger: touch keeps its own way', () => {
    expect(dragStarts({ ...MOUSE, pointerType: 'touch' }, CLEAR)).toBe(false);
  });

  test('not the other buttons, nor a second pointer', () => {
    expect(dragStarts({ ...MOUSE, button: 1 }, CLEAR)).toBe(false);
    expect(dragStarts({ ...MOUSE, button: 2 }, CLEAR)).toBe(false);
    expect(dragStarts({ ...MOUSE, isPrimary: false }, CLEAR)).toBe(false);
  });

  test('not from a button, link or field inside the card', () => {
    expect(dragStarts(MOUSE, { ...CLEAR, onControl: true })).toBe(false);
  });

  test('not from words already selected', () => {
    expect(dragStarts(MOUSE, { ...CLEAR, inSelection: true })).toBe(false);
  });
});

describe('when letting go is still a click', () => {
  test('a press that never moved past a few pixels is a click', () => {
    expect(dragIsClick('undecided')).toBe(true);
  });

  test('a drag any way at all is not, so the card is not opened as well', () => {
    expect(dragIsClick('sideways')).toBe(false);
    expect(dragIsClick('up')).toBe(false);
    expect(dragIsClick('other')).toBe(false);
  });
});
