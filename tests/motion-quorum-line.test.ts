import { describe, expect, test } from 'bun:test';
import { quorumLine } from '@robis/web/features/meetings/motions/motion-model.ts';

describe('the quorum line on a meeting’s motions', () => {
  test('counts who is here when voting seats are held', () => {
    expect(quorumLine({ met: false, votingSeats: 4 })).toEqual({
      lead: 'motion.quorumNotMet',
      detail: 'motion.quorumCount',
    });
    expect(quorumLine({ met: true, votingSeats: 4 })).toEqual({
      lead: 'motion.quorumMet',
      detail: 'motion.quorumCount',
    });
  });

  test('says nobody holds a voting seat, rather than 0 of 0, when none is held', () => {
    expect(quorumLine({ met: false, votingSeats: 0 })).toEqual({
      lead: 'motion.quorumNotMet',
      detail: 'motion.quorumNoSeats',
    });
  });
});
