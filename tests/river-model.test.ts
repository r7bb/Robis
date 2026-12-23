import { describe, expect, test } from 'bun:test';
import { stackSeries } from '@robis/web/features/home/hero-scene.ts';
import {
  bandAt,
  busiestDay,
  crestRoom,
  dayAfterKey,
  lastDays,
  RIVER_COLOURS,
  riverColours,
  riverKey,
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
  test('the busiest day reaches about seven tenths of the height, so nothing meets the top', () => {
    expect(crestRoom(160)).toBe(48);
    expect(crestRoom(400)).toBe(120);
  });

  test('a short river still leaves room for the label above its crest', () => {
    expect(crestRoom(80)).toBe(28);
  });
});

describe('the busiest day', () => {
  test('is the day with the most changes across every workspace shown', () => {
    expect(busiestDay([0, 3, 1, 2])).toEqual({ day: 1, total: 3 });
  });

  test('among days as busy, the most recent', () => {
    expect(busiestDay([3, 1, 3, 0])).toEqual({ day: 2, total: 3 });
  });

  test('is none for a quiet fortnight', () => {
    expect(busiestDay([0, 0, 0])).toBeNull();
  });
});

describe('the river by keyboard', () => {
  const at = { hovered: 5, pinned: null, days: 14, quiet: false } as const;

  test('arrows move the day shown, Escape lets go of it and of any pin', () => {
    expect(riverKey('ArrowRight', at)).toEqual({ hovered: 6, pinned: null, byKeys: true });
    expect(riverKey('Escape', { ...at, pinned: 5 })).toEqual({
      hovered: null,
      pinned: null,
      byKeys: false,
    });
  });

  test('Enter pins the day shown, or today with none, and lets go when pinned', () => {
    expect(riverKey('Enter', at)).toEqual({ hovered: 5, pinned: 5, byKeys: true });
    expect(riverKey('Enter', { ...at, hovered: null })).toEqual({
      hovered: 13,
      pinned: 13,
      byKeys: true,
    });
    expect(riverKey('Enter', { ...at, pinned: 5 })).toEqual({
      hovered: 5,
      pinned: null,
      byKeys: true,
    });
  });

  test('a quiet fortnight has nothing to pin, and other keys do nothing', () => {
    expect(riverKey('Enter', { ...at, quiet: true })).toBeNull();
    expect(riverKey('x', at)).toBeNull();
  });
});

describe('a shorter stretch of the river', () => {
  const series = [{ id: 'a', name: 'A', accent: '1 2 3', values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }];

  test('keeps the last days, ending today', () => {
    expect(lastDays(series, 3)[0]?.values).toEqual([8, 9, 10]);
  });

  test('keeps all of them when asked for more than there are, and leaves the original alone', () => {
    expect(lastDays(series, 30)[0]?.values).toHaveLength(10);
    expect(series[0]?.values).toHaveLength(10);
  });
});

describe('the colour of each band', () => {
  const series = ['a', 'b', 'c'].map((id) => ({ id, name: id, accent: '37 99 235', values: [1] }));

  test('follows the workspace by its place in the river, from the fixed order', () => {
    expect(riverColours(series).map((s) => s.accent)).toEqual(RIVER_COLOURS.slice(0, 3));
  });

  test('gives every workspace its own colour, even when their themes share one', () => {
    const colours = riverColours(series).map((s) => s.accent);
    expect(new Set(colours).size).toBe(colours.length);
  });

  test('leaves the given series as they were', () => {
    riverColours(series);
    expect(series.every((s) => s.accent === '37 99 235')).toBe(true);
  });
});
