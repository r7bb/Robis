import { describe, expect, test } from 'bun:test';
import { keyboardCover } from '@robis/web/lib/keyboard-cover.ts';

describe('how much of a box the on-screen keyboard covers', () => {
  test('nothing while the whole box is in view', () => {
    expect(keyboardCover(700, 0, 800)).toBe(0);
    expect(keyboardCover(800, 0, 800)).toBe(0);
  });

  test('the part of the box below what can be seen', () => {
    // A box down to 740, with a keyboard leaving the top 440 in view.
    expect(keyboardCover(740, 0, 440)).toBe(300);
  });

  test('a page panned up by the browser still counts from where the view starts', () => {
    expect(keyboardCover(740, 120, 440)).toBe(180);
  });

  test('whole pixels, never less than none', () => {
    expect(keyboardCover(740.6, 0, 440)).toBe(301);
    expect(keyboardCover(100, 50, 900.4)).toBe(0);
  });
});
