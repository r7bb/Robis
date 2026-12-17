import { describe, expect, test } from 'bun:test';
import {
  blockedTitle,
  boardBlocks,
  holdsUpChip,
  keysPhrase,
} from '@robis/web/features/board/board-blocks.ts';

const link = (blocked: string, blocker: string) => ({
  blockedId: blocked,
  blockedKey: blocked.toUpperCase(),
  blockerId: blocker,
  blockerKey: blocker.toUpperCase(),
});

describe('what a board knows about blocked work', () => {
  test('each card learns what it waits on and what it holds up, in the order sent', () => {
    const blocks = boardBlocks(
      ['rel-3'],
      [link('rel-3', 'rel-1'), link('rel-3', 'rel-2'), link('rel-4', 'rel-1')],
    );
    expect(blocks.blocked.has('rel-3')).toBe(true);
    expect(blocks.blocked.has('rel-4')).toBe(false);
    expect(blocks.waitingOn.get('rel-3')).toEqual(['REL-1', 'REL-2']);
    expect(blocks.holdingUp.get('rel-1')).toEqual(['REL-3', 'REL-4']);
    expect(blocks.holdingUp.get('rel-3')).toBeUndefined();
  });

  test('keys read as a phrase, the rest counted past three', () => {
    expect(keysPhrase([])).toBe('');
    expect(keysPhrase(['REL-4'])).toBe('REL-4');
    expect(keysPhrase(['REL-4', 'REL-9'])).toBe('REL-4 and REL-9');
    expect(keysPhrase(['A-1', 'A-2', 'A-3'])).toBe('A-1, A-2 and A-3');
    expect(keysPhrase(['A-1', 'A-2', 'A-3', 'A-4', 'A-5'])).toBe('A-1, A-2, A-3 and 2 more');
  });

  test('the Blocked chip names what it waits on, or says so plainly when not known', () => {
    expect(blockedTitle(['REL-4'])).toBe('Waiting on REL-4');
    expect(blockedTitle(undefined)).toBe('Waiting on an issue not yet done');
  });

  test('a card others wait on says how many, and which when read aloud', () => {
    expect(holdsUpChip(undefined)).toBeNull();
    expect(holdsUpChip([])).toBeNull();
    expect(holdsUpChip(['REL-7'])).toEqual({
      text: 'Holds up 1',
      title: 'Holding up REL-7: finishing this frees it',
    });
    expect(holdsUpChip(['REL-7', 'REL-8'])?.title).toBe(
      'Holding up REL-7 and REL-8: finishing this frees them',
    );
  });
});
