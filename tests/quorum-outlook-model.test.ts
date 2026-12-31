import { describe, expect, test } from 'bun:test';
import {
  answerOf,
  type OutlookSeat,
  type QuorumAnswer,
  quorumNeeded,
  quorumOutlook,
  quorumRiskDue,
  quorumRiskOnCard,
} from '@robis/shared';
import { translate, translatePlural } from '@robis/web/lib/i18n/translate.ts';

/**
 * Quorum at risk before a meeting, without a database: how the answers
 * so far count per voting seat, when Your day says so, and the copy in
 * English and Spanish.
 */

const seat = (seatId: string, userId: string | null): OutlookSeat => ({ seatId, userId });
const said = (pairs: [string, QuorumAnswer][]) => new Map(pairs);
const FIVE = ['a', 'b', 'c', 'd', 'e'].map((who) => seat(`seat-${who}`, who));

describe('the card', () => {
  test('says quorum is at risk only in the week before the start', () => {
    const now = new Date('2027-01-10T12:00:00Z');
    const later = (hours: number) => new Date(now.getTime() + hours * 3_600_000);
    expect(quorumRiskOnCard(later(1), now)).toBe(true);
    expect(quorumRiskOnCard(later(7 * 24), now)).toBe(true);
    expect(quorumRiskOnCard(later(7 * 24 + 1), now)).toBe(false);
    expect(quorumRiskOnCard(later(30 * 24), now)).toBe(false);
    expect(quorumRiskOnCard(later(-1), now)).toBe(false);
  });
});

describe('the outlook from the answers so far', () => {
  test('everyone said yes: not at risk', () => {
    const outlook = quorumOutlook({
      votingSeats: FIVE,
      answers: said(FIVE.map((one) => [one.userId!, 'yes'])),
      needed: 3,
    });
    expect(outlook).toEqual({
      seats: 5,
      yes: 5,
      no: 0,
      maybe: 0,
      unanswered: 0,
      vacant: 0,
      needed: 3,
      atRisk: false,
    });
  });

  test('fewer yes than needed is at risk; exactly the needed is not', () => {
    const two = said([
      ['a', 'yes'],
      ['b', 'yes'],
    ]);
    expect(quorumOutlook({ votingSeats: FIVE, answers: two, needed: 3 })).toMatchObject({
      yes: 2,
      unanswered: 3,
      atRisk: true,
    });
    const three = said([...two, ['c', 'yes']]);
    expect(quorumOutlook({ votingSeats: FIVE, answers: three, needed: 3 }).atRisk).toBe(false);
  });

  test('maybe, no and no answer are never a yes; a holder not asked counts as unanswered', () => {
    const outlook = quorumOutlook({
      votingSeats: FIVE,
      // `e` was not asked to the meeting, so is not in the answers at all.
      answers: said([
        ['a', 'yes'],
        ['b', 'maybe'],
        ['c', 'no'],
        ['d', null],
      ]),
      needed: 2,
    });
    expect(outlook).toEqual({
      seats: 5,
      yes: 1,
      no: 1,
      maybe: 1,
      unanswered: 2,
      vacant: 0,
      needed: 2,
      atRisk: true,
    });
  });

  test('a vacant seat is counted apart, never as a yes nor among the seats', () => {
    const outlook = quorumOutlook({
      votingSeats: [seat('s1', 'a'), seat('s2', null), seat('s3', 'b')],
      answers: said([
        ['a', 'yes'],
        ['b', 'yes'],
      ]),
      needed: 2,
    });
    expect(outlook).toMatchObject({ seats: 2, yes: 2, unanswered: 0, vacant: 1, atRisk: false });
  });

  test('one person holding two seats counts per seat, as quorum at the meeting does', () => {
    const votingSeats = [seat('chair', 'a'), seat('treasurer', 'a'), seat('secretary', 'b')];
    const yes = quorumOutlook({ votingSeats, answers: said([['a', 'yes']]), needed: 2 });
    expect(yes).toMatchObject({ seats: 3, yes: 2, unanswered: 1, atRisk: false });
    const no = quorumOutlook({ votingSeats, answers: said([['a', 'no']]), needed: 2 });
    expect(no).toMatchObject({ seats: 3, yes: 0, no: 2, unanswered: 1, atRisk: true });
  });

  test('with no voting seats held there is nothing at risk', () => {
    expect(quorumOutlook({ votingSeats: [], answers: said([]), needed: 1 })).toEqual({
      seats: 0,
      yes: 0,
      no: 0,
      maybe: 0,
      unanswered: 0,
      vacant: 0,
      needed: 1,
      atRisk: false,
    });
    const allVacant = [seat('s1', null), seat('s2', null)];
    expect(quorumOutlook({ votingSeats: allVacant, answers: said([]), needed: 1 })).toMatchObject({
      seats: 0,
      vacant: 2,
      atRisk: false,
    });
  });

  test('needed comes from the quorum rule, as at the meeting', () => {
    const needed = quorumNeeded({ kind: 'majority' }, FIVE.length);
    expect(needed).toBe(3);
    const outlook = quorumOutlook({
      votingSeats: FIVE,
      answers: said([
        ['a', 'yes'],
        ['b', 'yes'],
      ]),
      needed,
    });
    expect(outlook.atRisk).toBe(true);
  });

  test('a stored pending response is no answer yet', () => {
    expect(answerOf('pending')).toBe(null);
    expect(answerOf('yes')).toBe('yes');
    expect(answerOf('maybe')).toBe('maybe');
    expect(answerOf('no')).toBe('no');
  });
});

describe('when Your day says so', () => {
  const zone = 'Europe/London';
  const at = (iso: string) => new Date(iso);

  test('the day before and on the day, on the meeting’s own clock', () => {
    const start = at('2027-01-14T18:00:00Z');
    expect(quorumRiskDue(start, at('2027-01-12T23:59:00Z'), zone)).toBe(false);
    expect(quorumRiskDue(start, at('2027-01-13T00:00:00Z'), zone)).toBe(true);
    expect(quorumRiskDue(start, at('2027-01-14T09:00:00Z'), zone)).toBe(true);
    expect(quorumRiskDue(start, at('2027-01-14T17:59:00Z'), zone)).toBe(true);
  });

  test('never once the meeting has started', () => {
    const start = at('2027-01-14T18:00:00Z');
    expect(quorumRiskDue(start, start, zone)).toBe(false);
    expect(quorumRiskDue(start, at('2027-01-14T19:00:00Z'), zone)).toBe(false);
  });

  test('the day is the meeting zone’s, not UTC’s', () => {
    // 09:00 on 14 January in Auckland is 20:00 UTC on 13 January.
    const start = at('2027-01-13T20:00:00Z');
    const auckland = 'Pacific/Auckland';
    // 10:00 on 12 January in Auckland: two days ahead there, though one in UTC.
    expect(quorumRiskDue(start, at('2027-01-11T21:00:00Z'), auckland)).toBe(false);
    // 00:30 on 13 January in Auckland: the day before.
    expect(quorumRiskDue(start, at('2027-01-12T11:30:00Z'), auckland)).toBe(true);
  });

  test('across a change of the clocks the day before is still the day before', () => {
    const zone = 'America/New_York';
    // Monday 15 March 2027, 09:00 EDT; the clocks went forward on Sunday 14 March.
    const start = at('2027-03-15T13:00:00Z');
    // Sunday 14 March, 00:30 EST.
    expect(quorumRiskDue(start, at('2027-03-14T05:30:00Z'), zone)).toBe(true);
    // Saturday 13 March, 23:30 EST.
    expect(quorumRiskDue(start, at('2027-03-14T04:30:00Z'), zone)).toBe(false);
  });
});

describe('the copy', () => {
  test('the card’s lines in English, one and many', () => {
    expect(translatePlural('en', 'meeting.quorumRisk.line', 5, { yes: 2, needed: 3 })).toBe(
      'Quorum at risk: 2 of 5 voting seats said yes, 3 needed.',
    );
    expect(translatePlural('en', 'meeting.quorumRisk.line', 1, { yes: 0, needed: 1 })).toBe(
      'Quorum at risk: 0 of 1 voting seat said yes, 1 needed.',
    );
    expect(translatePlural('en', 'meeting.quorumRisk.unanswered', 3)).toBe('3 have not answered.');
    expect(translatePlural('en', 'meeting.quorumRisk.unanswered', 1)).toBe('1 has not answered.');
  });

  test('Your day’s line in English', () => {
    expect(
      translatePlural('en', 'meeting.quorumRisk.day.title', 5, {
        meeting: 'Board, January',
        yes: 2,
      }),
    ).toBe('Quorum at risk for Board, January: 2 of 5 voting seats said yes.');
    expect(
      translatePlural('en', 'meeting.quorumRisk.day.title', 1, { meeting: 'Board', yes: 0 }),
    ).toBe('Quorum at risk for Board: 0 of 1 voting seat said yes.');
  });

  test('in Spanish, one and many', () => {
    expect(translatePlural('es', 'meeting.quorumRisk.line', 5, { yes: 2, needed: 3 })).toBe(
      'Quórum en riesgo: 2 de 5 cargos con voto han dicho que sí, se necesitan 3.',
    );
    expect(translatePlural('es', 'meeting.quorumRisk.line', 1, { yes: 0, needed: 1 })).toBe(
      'Quórum en riesgo: 0 de 1 cargo con voto ha dicho que sí, se necesitan 1.',
    );
    expect(translatePlural('es', 'meeting.quorumRisk.unanswered', 3)).toBe('3 no han respondido.');
    expect(translatePlural('es', 'meeting.quorumRisk.unanswered', 1)).toBe('1 no ha respondido.');
    expect(
      translatePlural('es', 'meeting.quorumRisk.day.title', 5, {
        meeting: 'Junta, enero',
        yes: 2,
      }),
    ).toBe('Quórum en riesgo en Junta, enero: 2 de 5 cargos con voto han dicho que sí.');
  });

  test('no dashes, curly apostrophes only, and no promises', () => {
    const keys = [
      'meeting.quorumRisk.line.one',
      'meeting.quorumRisk.line.other',
      'meeting.quorumRisk.unanswered.one',
      'meeting.quorumRisk.unanswered.other',
      'meeting.quorumRisk.day.heading',
      'meeting.quorumRisk.day.title.one',
      'meeting.quorumRisk.day.title.other',
      'meeting.quorumRisk.day.when',
    ] as const;
    for (const locale of ['en', 'es'] as const) {
      for (const key of keys) {
        const words = translate(locale, key);
        expect(words).not.toMatch(/[\u2013\u2014']/);
        expect(words).not.toMatch(/guarantee|certain|garantiz/i);
      }
    }
    expect(
      translate('en', 'meeting.quorumRisk.day.when', { day: 'Thu 14 Jan', workspace: 'Trust' }),
    ).toBe('Thu 14 Jan, Trust. From the answers so far.');
  });
});
