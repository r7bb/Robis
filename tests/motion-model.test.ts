import { describe, expect, test } from 'bun:test';
import {
  agentCan,
  can,
  type MotionSituation,
  motionAdopted,
  motionAdvice,
  motionDecisionTitle,
  motionResultLine,
  quorumNeeded,
  quorumOf,
  secretBallotTooFew,
  showsBreakdown,
} from '@robis/shared';
import { describeEvent } from '@robis/web/lib/audit-events.ts';

/**
 * Motions and votes (O4) without a database: quorum, the majority rule,
 * when a result shows its numbers, the helper's advice, and the words a
 * decision made from a motion carries.
 */

describe('quorum', () => {
  test('a majority of voting seats unless set: more than half', () => {
    expect(quorumNeeded({ kind: 'majority' }, 3)).toBe(2);
    expect(quorumNeeded({ kind: 'majority' }, 4)).toBe(3);
    expect(quorumNeeded({ kind: 'majority' }, 9)).toBe(5);
    // No voting seats held: a vote can never be had.
    expect(quorumNeeded({ kind: 'majority' }, 0)).toBe(1);
  });

  test('a number of seats, as set', () => {
    expect(quorumNeeded({ kind: 'count', value: 7 }, 12)).toBe(7);
    // Asked for more than the body has: no quorum until seats are filled.
    expect(quorumOf({ kind: 'count', value: 7 }, 5, 5).met).toBe(false);
  });

  test('a share rounds up, and is never less than one', () => {
    expect(quorumNeeded({ kind: 'share', value: 50 }, 5)).toBe(3);
    expect(quorumNeeded({ kind: 'share', value: 66 }, 9)).toBe(6);
    expect(quorumNeeded({ kind: 'share', value: 10 }, 3)).toBe(1);
    expect(quorumNeeded({ kind: 'share', value: 100 }, 0)).toBe(1);
  });

  test('met when enough are present', () => {
    expect(quorumOf({ kind: 'majority' }, 5, 3)).toEqual({
      votingSeats: 5,
      present: 3,
      needed: 3,
      met: true,
    });
    expect(quorumOf({ kind: 'majority' }, 5, 2).met).toBe(false);
  });
});

describe('the majority rule', () => {
  test('more yes than no; abstentions do not count; a tie fails', () => {
    expect(motionAdopted({ yes: 3, no: 2, abstain: 10 })).toBe(true);
    expect(motionAdopted({ yes: 2, no: 2, abstain: 0 })).toBe(false);
    expect(motionAdopted({ yes: 0, no: 0, abstain: 5 })).toBe(false);
    expect(motionAdopted({ yes: 1, no: 0, abstain: 0 })).toBe(true);
  });

  test('fewer than three votes show no numbers, except in a roll call', () => {
    expect(showsBreakdown('secret', { yes: 1, no: 1, abstain: 0 })).toBe(false);
    expect(showsBreakdown('secret', { yes: 1, no: 1, abstain: 1 })).toBe(true);
    expect(showsBreakdown('voice', { yes: 2, no: 0, abstain: 0 })).toBe(false);
    expect(showsBreakdown('hands', { yes: 0, no: 0, abstain: 0 })).toBe(false);
    expect(showsBreakdown('roll_call', { yes: 1, no: 0, abstain: 0 })).toBe(true);
  });

  test('a secret ballot closes only from three ballots: fewer would say who chose what', () => {
    expect(secretBallotTooFew('secret', 0)).toBe(true);
    expect(secretBallotTooFew('secret', 2)).toBe(true);
    expect(secretBallotTooFew('secret', 3)).toBe(false);
    // Other methods are never held back this way.
    expect(secretBallotTooFew('roll_call', 1)).toBe(false);
    expect(secretBallotTooFew('hands', 0)).toBe(false);
  });
});

describe('who takes part', () => {
  test('members, never guests or agents', () => {
    expect(can('MEMBER', 'motion:take_part')).toBe(true);
    expect(can('ADMIN', 'motion:take_part')).toBe(true);
    expect(can('GUEST', 'motion:take_part')).toBe(false);
    expect(agentCan('MEMBER', 'motion:take_part')).toBe(false);
  });
});

const situation = (over: Partial<MotionSituation> = {}, viewer = {}): MotionSituation => ({
  state: 'moved',
  method: null,
  amendment: false,
  amendmentOpen: false,
  quorumMet: true,
  ballots: null,
  ...over,
  viewer: {
    voting: true,
    present: true,
    mover: false,
    chair: false,
    voted: false,
    declared: false,
    ...viewer,
  },
});

describe('what can I do now?', () => {
  test('a motion just moved: another voting seat may second it; the mover waits', () => {
    expect(motionAdvice(situation())).toEqual(['second']);
    expect(motionAdvice(situation({}, { mover: true }))).toEqual(['awaitSecond', 'withdraw']);
    expect(motionAdvice(situation({}, { voting: false }))).toEqual(['follow']);
  });

  test('seconded: the chair opens debate', () => {
    expect(motionAdvice(situation({ state: 'seconded' }, { voting: false, chair: true }))).toEqual([
      'openDebate',
      'withdraw',
    ]);
    expect(motionAdvice(situation({ state: 'seconded' }))).toEqual(['speak']);
  });

  test('in debate: speak, amend, call the question, or wait for quorum', () => {
    expect(motionAdvice(situation({ state: 'debating' }))).toEqual([
      'speak',
      'amend',
      'callQuestion',
    ]);
    expect(motionAdvice(situation({ state: 'debating', quorumMet: false }))).toEqual([
      'speak',
      'amend',
      'needQuorum',
    ]);
    expect(motionAdvice(situation({ state: 'debating' }, { voting: false, chair: true }))).toEqual([
      'speak',
      'callVote',
      'withdraw',
    ]);
    // An amendment open on it is settled first; an amendment is not amended again.
    expect(motionAdvice(situation({ state: 'debating', amendmentOpen: true }))).toEqual([
      'speak',
      'amend',
      'settleAmendment',
    ]);
    expect(motionAdvice(situation({ state: 'debating', amendment: true }))).toEqual([
      'speak',
      'callQuestion',
    ]);
  });

  test('voting: cast your own vote, or the chair counts', () => {
    expect(motionAdvice(situation({ state: 'voting', method: 'secret' }))).toEqual(['vote']);
    expect(
      motionAdvice(situation({ state: 'voting', method: 'roll_call' }, { voted: true })),
    ).toEqual(['voted']);
    expect(motionAdvice(situation({ state: 'voting', method: 'voice' }))).toEqual(['counted']);
    expect(
      motionAdvice(situation({ state: 'voting', method: 'hands' }, { voting: false, chair: true })),
    ).toEqual(['counted', 'closeVote']);
  });

  test('voting: a seat that declared an interest is told it does not vote, present or not', () => {
    expect(
      motionAdvice(situation({ state: 'voting', method: 'roll_call' }, { declared: true })),
    ).toEqual(['declared']);
    expect(
      motionAdvice(
        situation({ state: 'voting', method: 'secret' }, { declared: true, present: false }),
      ),
    ).toEqual(['declared']);
  });

  test('voting: not marked present, or a secret ballot short of three', () => {
    expect(
      motionAdvice(situation({ state: 'voting', method: 'roll_call' }, { present: false })),
    ).toEqual(['notPresent']);
    expect(
      motionAdvice(
        situation(
          { state: 'voting', method: 'secret', ballots: 2 },
          { voting: false, chair: true },
        ),
      ),
    ).toEqual(['voidVote']);
    expect(
      motionAdvice(
        situation(
          { state: 'voting', method: 'secret', ballots: 3 },
          { voting: false, chair: true },
        ),
      ),
    ).toEqual(['closeVote']);
  });

  test('settled: says how it ended', () => {
    expect(motionAdvice(situation({ state: 'adopted' }))).toEqual(['adopted']);
    expect(motionAdvice(situation({ state: 'failed' }, { chair: true }))).toEqual(['failed']);
    expect(motionAdvice(situation({ state: 'withdrawn' }))).toEqual(['withdrawn']);
  });
});

describe('the decision a motion becomes', () => {
  test('carries how it was voted on, and the numbers only when they may be shown', () => {
    expect(
      motionResultLine(
        { method: 'hands', totals: { yes: 4, no: 1, abstain: 0 }, meetingTitle: 'Board' },
        'en',
      ),
    ).toBe(
      'Motion adopted by show of hands at Board, as counted by the chair: 4 yes, 1 no, 0 abstaining.',
    );
    expect(
      motionResultLine(
        { method: 'voice', totals: { yes: 4, no: 1, abstain: 0 }, meetingTitle: 'Junta' },
        'es',
      ),
    ).toBe(
      'Moción aprobada por votación a viva voz en Junta, según el recuento de la presidencia: 4 a favor, 1 en contra, 0 abstenciones.',
    );
    expect(
      motionResultLine(
        { method: 'secret', totals: { yes: 2, no: 0, abstain: 0 }, meetingTitle: 'Board' },
        'en',
      ),
    ).toBe('Motion adopted by secret ballot at Board. Too few votes to show a breakdown.');
    expect(
      motionResultLine(
        { method: 'roll_call', totals: { yes: 3, no: 0, abstain: 1 }, meetingTitle: 'Junta' },
        'es',
      ),
    ).toBe(
      'Moción aprobada por votación nominal en Junta: 3 a favor, 0 en contra, 1 abstenciones.',
    );
  });

  test('its title is the first line, cut to fit', () => {
    expect(motionDecisionTitle('Buy chairs\nfor the hall', 120)).toBe('Buy chairs');
    expect(motionDecisionTitle('a'.repeat(130), 120)).toBe(`${'a'.repeat(119)}…`);
  });
});

describe('the record', () => {
  test('a secret ballot’s entry says a seat voted, never how', () => {
    expect(describeEvent('motion.vote_cast', { seat: 'Treasurer', method: 'secret' })).toBe(
      'voted in a secret ballot as Treasurer',
    );
    expect(
      describeEvent('motion.vote_cast', { seat: 'Treasurer', method: 'roll_call', vote: 'no' }),
    ).toBe('voted no as Treasurer in a roll call');
    expect(describeEvent('motion.adopted', { excerpt: 'Buy chairs' })).toBe(
      'recorded a motion as adopted · Buy chairs',
    );
    expect(describeEvent('motion.vote_voided', { excerpt: 'Buy chairs', method: 'secret' })).toBe(
      'voided the vote on a motion · Buy chairs',
    );
    expect(
      describeEvent('motion.interest_declared', {
        excerpt: 'Hire the band',
        seat: 'Secretary',
        withNote: true,
      }),
    ).toBe('declared an interest as Secretary · Hire the band');
  });
});
