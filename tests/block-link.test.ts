import { describe, expect, test } from 'bun:test';
import { BLOCK_WAYS, blockHint, blockLink } from '@robis/web/features/issues/block-link.ts';

describe('a block made from either side', () => {
  test('waits on: the issue you are on waits, the other blocks it', () => {
    expect(blockLink('waits', 'here', 'other')).toEqual({ blockedId: 'here', blockerId: 'other' });
  });

  test('holds up: the other issue waits, the one you are on blocks it', () => {
    expect(blockLink('holds', 'here', 'other')).toEqual({ blockedId: 'other', blockerId: 'here' });
  });

  test('both ways are offered, waits on first, each with its own hint', () => {
    expect(BLOCK_WAYS.map((w) => w.way)).toEqual(['waits', 'holds']);
    expect(blockHint('waits', 'WR-3')).not.toBe(blockHint('holds', 'WR-3'));
  });

  test('the hint gives a key from the issue’s own board, never one from elsewhere', () => {
    expect(blockHint('waits', 'WR-3')).toBe('Waits on, by key: WR-12');
    expect(blockHint('holds', 'WR-3')).toBe('Holds up, by key: WR-14');
  });

  test('the hint never suggests the issue it is on', () => {
    expect(blockHint('waits', 'WR-12')).toBe('Waits on, by key: WR-13');
  });

  test('without a key to go by, the hint still reads as an example', () => {
    expect(blockHint('waits', undefined)).toBe('Waits on, by key: REL-12');
    expect(blockHint('holds', 'not a key')).toBe('Holds up, by key: REL-14');
  });
});
