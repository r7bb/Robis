import { describe, expect, test } from 'bun:test';
import {
  BOARD_QUIET_DAYS,
  DECISIONS_QUIET_DAYS,
  isFlagged,
  OBSERVER_MIN_AGREED,
  type TeamHealthFacts,
  teamHealthOf,
} from '@robis/shared';

/** A team's four signals, from the facts the server reads: states and days alone. */

const NOW = new Date('2027-03-15T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
const dayOf = (at: Date) => at.toISOString().slice(0, 10);

const NOTHING: TeamHealthFacts = {
  agreed: 6,
  round: null,
  charter: null,
  lastMove: null,
  lastDecision: null,
};

describe('teamHealthOf', () => {
  test('a team with nothing yet: no round, no charter, a quiet board, no decisions', () => {
    expect(teamHealthOf(NOTHING, NOW)).toEqual({
      checkin: { state: 'no_round', on: null },
      charter: { state: 'none', on: null },
      board: { state: 'quiet', on: null },
      decisions: { state: 'quiet', on: null },
    });
  });

  test('under the floor of people who said yes, every signal is too few to show', () => {
    const tooFew = { state: 'too_few', on: null } as const;
    expect(
      teamHealthOf(
        {
          agreed: OBSERVER_MIN_AGREED - 1,
          round: { closesAt: daysAgo(1), answered: 0 },
          charter: { askedAt: daysAgo(3), asked: 4, agreed: 1, lastAgreedAt: daysAgo(2) },
          lastMove: daysAgo(1),
          lastDecision: daysAgo(1),
        },
        NOW,
      ),
    ).toEqual({ checkin: tooFew, charter: tooFew, board: tooFew, decisions: tooFew });
  });

  test('check in: missed below half of those who said yes, answered at half or more', () => {
    const closesAt = new Date('2027-03-14T17:45:12Z');
    const round = (agreed: number, answered: number) =>
      teamHealthOf({ ...NOTHING, agreed, round: { closesAt, answered } }, NOW).checkin;
    // The day alone, never the time.
    expect(round(6, 2)).toEqual({ state: 'missed', on: '2027-03-14' });
    expect(round(6, 3)).toEqual({ state: 'answered', on: '2027-03-14' });
    expect(round(5, 2).state).toBe('missed');
    expect(round(5, 3).state).toBe('answered');
    // More answers than people who said yes cannot happen; it reads as all of them.
    expect(round(5, 9).state).toBe('answered');
  });

  test('charter: agreed only when everyone asked has agreed', () => {
    const askedAt = daysAgo(10);
    const lastAgreedAt = daysAgo(2);
    const charter = (asked: number, agreed: number) =>
      teamHealthOf(
        {
          ...NOTHING,
          charter: { askedAt, asked, agreed, lastAgreedAt: agreed ? lastAgreedAt : null },
        },
        NOW,
      ).charter;
    expect(charter(4, 3)).toEqual({ state: 'not_agreed', on: dayOf(askedAt) });
    expect(charter(4, 4)).toEqual({ state: 'agreed', on: dayOf(lastAgreedAt) });
    expect(charter(0, 0)).toEqual({ state: 'not_agreed', on: dayOf(askedAt) });
  });

  test('board and decisions go quiet after their days', () => {
    const recent = teamHealthOf(
      {
        ...NOTHING,
        lastMove: daysAgo(BOARD_QUIET_DAYS - 1),
        lastDecision: daysAgo(DECISIONS_QUIET_DAYS - 1),
      },
      NOW,
    );
    expect(recent.board.state).toBe('moving');
    expect(recent.decisions.state).toBe('recent');
    const old = teamHealthOf(
      {
        ...NOTHING,
        lastMove: daysAgo(BOARD_QUIET_DAYS),
        lastDecision: daysAgo(DECISIONS_QUIET_DAYS),
      },
      NOW,
    );
    expect(old.board).toEqual({ state: 'quiet', on: dayOf(daysAgo(BOARD_QUIET_DAYS)) });
    expect(old.decisions).toEqual({
      state: 'quiet',
      on: dayOf(daysAgo(DECISIONS_QUIET_DAYS)),
    });
  });

  test('the states worth a look are flagged', () => {
    for (const state of ['missed', 'not_agreed', 'none', 'quiet']) {
      expect(isFlagged(state)).toBe(true);
    }
    for (const state of ['answered', 'too_few', 'no_round', 'agreed', 'moving', 'recent']) {
      expect(isFlagged(state)).toBe(false);
    }
  });
});
