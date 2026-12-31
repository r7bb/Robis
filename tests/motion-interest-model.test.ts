import { describe, expect, test } from 'bun:test';
import {
  mayDeclareInterest,
  situationOf,
} from '@robis/web/features/meetings/motions/motion-model.ts';
import type { Board, Motion } from '@robis/web/features/meetings/motions/use-motions.ts';

/**
 * Where a viewer stands on declaring an interest, without React: who may
 * declare (an open motion, a seat that has neither voted nor declared),
 * and whether they are told they do not vote.
 */

const PRESIDENT = '00000000-0000-4000-8000-000000000001';
const TREASURER = '00000000-0000-4000-8000-000000000002';

const motion = (over: Partial<Motion> = {}): Motion => ({
  id: '00000000-0000-4000-8000-0000000000aa',
  parentMotionId: null,
  text: 'Award the catering contract.',
  originalText: 'Award the catering contract.',
  state: 'debating',
  method: null,
  movedBy: { seatId: TREASURER, seatName: 'Treasurer', name: 'Ben' },
  secondedBy: null,
  result: null,
  rollCall: null,
  votedCount: null,
  yourSeatsVoted: [],
  interests: [],
  yourInterestHints: [],
  decision: null,
  minutes: null,
  consentAgenda: false,
  openedAt: null,
  closedAt: null,
  createdAt: '2027-01-14T18:00:00.000Z',
  ...over,
});

const board = (seats: string[], motions: Motion[] = []): Board => ({
  motions,
  present: [],
  quorum: { rule: { kind: 'majority' }, votingSeats: 3, present: 0, needed: 2, met: false },
  checkIn: { open: false, expiresAt: null },
  proxies: { allowed: false, open: false, seats: [], appointable: [], choices: [], voteFor: [] },
  you: {
    chair: false,
    seats: seats.map((id) => ({ id, name: id === PRESIDENT ? 'President' : 'Treasurer' })),
    present: false,
  },
});

const declared = (seatId: string) => ({
  seatId,
  seatName: 'President',
  note: null,
  declaredAt: '2027-01-14T18:05:00.000Z',
});

describe('declaring an interest', () => {
  test('a holder of a voting seat may, on an open motion, whether present or not', () => {
    for (const state of ['moved', 'seconded', 'debating', 'voting'] as const) {
      expect(mayDeclareInterest(motion({ state }), board([PRESIDENT]))).toBe(true);
    }
  });

  test('nobody may on a settled motion, nor without a voting seat', () => {
    for (const state of ['adopted', 'failed', 'withdrawn'] as const) {
      expect(mayDeclareInterest(motion({ state }), board([PRESIDENT]))).toBe(false);
    }
    expect(mayDeclareInterest(motion(), board([]))).toBe(false);
  });

  test('not once the seat has voted or declared; another seat they hold still may', () => {
    const voted = motion({ state: 'voting', yourSeatsVoted: [PRESIDENT] });
    expect(mayDeclareInterest(voted, board([PRESIDENT]))).toBe(false);
    const once = motion({ interests: [declared(PRESIDENT)] });
    expect(mayDeclareInterest(once, board([PRESIDENT]))).toBe(false);
    expect(mayDeclareInterest(once, board([PRESIDENT, TREASURER]))).toBe(true);
  });

  test('a viewer whose seat declared is told they do not vote; another reader is not', () => {
    const once = motion({ state: 'voting', method: 'roll_call', interests: [declared(PRESIDENT)] });
    expect(situationOf(once, board([PRESIDENT], [once])).viewer.declared).toBe(true);
    expect(situationOf(once, board([TREASURER], [once])).viewer.declared).toBe(false);
    expect(situationOf(once, board([], [once])).viewer.declared).toBe(false);
  });
});
