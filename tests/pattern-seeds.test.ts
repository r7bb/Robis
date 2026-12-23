import { describe, expect, test } from 'bun:test';
import { AVATAR_SEED } from '@robis/shared';
import { patternSeeds, seedOfTint } from '@robis/web/features/welcome/pattern-seeds.ts';
import { TINTS, tintOf } from '@robis/web/lib/tints.ts';

describe('seedOfTint', () => {
  test('finds a seed that draws each tint', () => {
    for (const tint of TINTS) {
      expect(tintOf(seedOfTint(tint, 'orb-k3j9x0qa'))).toBe(tint);
    }
  });
});

describe('patternSeeds', () => {
  test('offers every tint once, the own pattern first', () => {
    const seeds = patternSeeds('id-3f1c9a7e0b2d', 'orb-k3j9x0qa');

    expect(seeds[0]).toBe('id-3f1c9a7e0b2d');
    expect(seeds).toHaveLength(TINTS.length);
    expect(new Set(seeds.map(tintOf))).toEqual(new Set(TINTS));
  });

  test('offers every tint once with no own pattern', () => {
    const seeds = patternSeeds(null, 'orb-k3j9x0qa');

    expect(seeds.map(tintOf)).toEqual([...TINTS]);
  });

  test('keeps every seed inside the rule the API checks', () => {
    for (const seed of patternSeeds('id-3f1c9a7e0b2d', 'orb-zzzzzzzz')) {
      expect(seed).toMatch(AVATAR_SEED);
    }
  });
});
