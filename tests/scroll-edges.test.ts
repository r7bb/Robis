import { describe, expect, test } from 'bun:test';
import { edgeFade, edgesOf } from '@robis/web/lib/scroll-edges.ts';

describe('which edges of a sideways strip have more beyond them', () => {
  test('a strip that fits has none', () => {
    expect(edgesOf({ scrollLeft: 0, clientWidth: 700, scrollWidth: 700 })).toEqual({
      left: false,
      right: false,
    });
  });

  test('at the start of a wider strip, only the right has more', () => {
    expect(edgesOf({ scrollLeft: 0, clientWidth: 688, scrollWidth: 900 })).toEqual({
      left: false,
      right: true,
    });
  });

  test('in the middle, both sides do', () => {
    expect(edgesOf({ scrollLeft: 100, clientWidth: 688, scrollWidth: 900 })).toEqual({
      left: true,
      right: true,
    });
  });

  test('scrolled to the end, only the left does, a pixel or two of rounding aside', () => {
    expect(edgesOf({ scrollLeft: 211, clientWidth: 688, scrollWidth: 900 })).toEqual({
      left: true,
      right: false,
    });
  });
});

describe('the fade at an edge with more beyond it', () => {
  test('nothing to fade gives no mask', () => {
    expect(edgeFade({ left: false, right: false })).toBe('none');
  });

  test('more to the right fades only the right edge', () => {
    expect(edgeFade({ left: false, right: true })).toBe(
      'linear-gradient(to right, black, black calc(100% - 1.5rem), transparent)',
    );
  });

  test('more both ways fades both edges', () => {
    expect(edgeFade({ left: true, right: true })).toBe(
      'linear-gradient(to right, transparent, black 1.5rem, black calc(100% - 1.5rem), transparent)',
    );
  });
});
