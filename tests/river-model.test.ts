import { describe, expect, test } from 'bun:test';
import { stackSeries } from '@robis/web/features/home/hero-scene.ts';
import {
  bandAt,
  crestRoom,
  dayAfterKey,
  toggleShown,
} from '@robis/web/features/home/river-model.ts';

const stacked = stackSeries([
  { id: 'eng', values: [2, 4] },
  { id: 'design', values: [3, 1] },
]);

describe('the band under the pointer', () => {
  test('is the one whose stretch of that day holds the height', () => {
    expect(bandAt(stacked, 0, 1)).toBe('eng');
    expect(bandAt(stacked, 0, 4)).toBe('design');
  });

  test('is none above the top of the river or for a day it does not have', () => {
    expect(bandAt(stacked, 0, 9)).toBeNull();
    expect(bandAt(stacked, 7, 1)).toBeNull();
  });
});

describe('stepping through the days by keyboard', () => {
  test('arrows move a day, Home and End go to either end', () => {
    expect(dayAfterKey(null, 'ArrowLeft', 14)).toBe(13);
    expect(dayAfterKey(5, 'ArrowLeft', 14)).toBe(4);
    expect(dayAfterKey(5, 'ArrowRight', 14)).toBe(6);
    expect(dayAfterKey(5, 'Home', 14)).toBe(0);
    expect(dayAfterKey(5, 'End', 14)).toBe(13);
  });

  test('stops at the ends rather than wrapping', () => {
    expect(dayAfterKey(0, 'ArrowLeft', 14)).toBe(0);
    expect(dayAfterKey(13, 'ArrowRight', 14)).toBe(13);
  });

  test('any other key is not a step', () => {
    expect(dayAfterKey(5, 'a', 14)).toBeUndefined();
  });
});

describe('showing and hiding a workspace', () => {
  test('hides a shown one and shows a hidden one, leaving the set it came from alone', () => {
    const hidden = new Set<string>();
    const after = toggleShown(hidden, 'eng', 3);
    expect([...after]).toEqual(['eng']);
    expect(hidden.size).toBe(0);
    expect([...toggleShown(after, 'eng', 3)]).toEqual([]);
  });

  test('never hides the last one showing', () => {
    const hidden = new Set(['eng', 'design']);
    expect(toggleShown(hidden, 'launch', 3)).toBe(hidden);
  });
});

describe('room above the busiest day', () => {
  test('keeps a crest and its marker clear of the top at any height', () => {
    expect(crestRoom(160)).toBe(16);
    expect(crestRoom(80)).toBe(12);
    expect(crestRoom(400)).toBe(28);
  });
});
