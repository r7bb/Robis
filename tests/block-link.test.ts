import { describe, expect, test } from 'bun:test';
import { BLOCK_WAYS, blockLink } from '@robis/web/features/issues/block-link.ts';

describe('a block made from either side', () => {
  test('waits on: the issue you are on waits, the other blocks it', () => {
    expect(blockLink('waits', 'here', 'other')).toEqual({ blockedId: 'here', blockerId: 'other' });
  });

  test('holds up: the other issue waits, the one you are on blocks it', () => {
    expect(blockLink('holds', 'here', 'other')).toEqual({ blockedId: 'other', blockerId: 'here' });
  });

  test('both ways are offered, waits on first, each with its own hint', () => {
    expect(BLOCK_WAYS.map((w) => w.way)).toEqual(['waits', 'holds']);
    expect(new Set(BLOCK_WAYS.map((w) => w.placeholder)).size).toBe(2);
  });
});
