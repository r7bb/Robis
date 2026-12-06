import { describe, expect, test } from 'bun:test';
import { WIP_LIMIT_MAX } from '@robis/shared';
import { limitState, readLimit, withLimit } from '@robis/web/features/board/wip-limits.ts';

describe('a column against its limit', () => {
  test('none without one; within, at, and over', () => {
    expect(limitState(5, undefined)).toBe('none');
    expect(limitState(2, 3)).toBe('within');
    expect(limitState(3, 3)).toBe('at');
    expect(limitState(4, 3)).toBe('over');
  });
});

describe('setting one column’s limit', () => {
  test('set, replaced and cleared, the limits given left as they were', () => {
    const before = { IN_PROGRESS: 3 } as const;
    expect(withLimit(before, 'IN_REVIEW', 2)).toEqual({ IN_PROGRESS: 3, IN_REVIEW: 2 });
    expect(withLimit(before, 'IN_PROGRESS', 5)).toEqual({ IN_PROGRESS: 5 });
    expect(withLimit(before, 'IN_PROGRESS', null)).toEqual({});
    expect(before).toEqual({ IN_PROGRESS: 3 });
  });
});

describe('a limit as typed', () => {
  test('a whole number from 1 to the most; empty is no limit; anything else is not one', () => {
    expect(readLimit(' 4 ')).toBe(4);
    expect(readLimit('')).toBeNull();
    expect(readLimit('0')).toBeUndefined();
    expect(readLimit('2.5')).toBeUndefined();
    expect(readLimit('-1')).toBeUndefined();
    expect(readLimit('three')).toBeUndefined();
    expect(readLimit(String(WIP_LIMIT_MAX + 1))).toBeUndefined();
  });
});
