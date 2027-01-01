import { describe, expect, test } from 'bun:test';
import * as content from '@robis/scripts/demo/day-board-content.ts';
import {
  isBoardWorkspace,
  lastMeetingStart,
  nextMeetingStart,
  passedResolutionAt,
  SEAT_PLAN,
  type SeatRow,
  TERMS_BEGAN_DAYS_AGO,
  termsToStart,
  VACANT_SEAT,
} from '@robis/scripts/demo/day-board-plan.ts';
import { localMidnight } from '@robis/scripts/demo/day-dates.ts';

/**
 * A board's working day in the demo (demo:day, day-board.ts): who holds
 * which seat, when its meetings fall, and the words it uses. The runner
 * itself is run against a local stack.
 */

const IDS = { owner: 'u-owner', alex: 'u-alex', john: 'u-john', mia: 'u-mia' };

const seat = (name: string, voting: boolean, holder: string | null = null): SeatRow => ({
  id: `s-${name}`,
  name,
  voting,
  holder: holder ? { userId: holder } : null,
  archivedAt: null,
});

/** The board of directors template's seats, with the vacant one added. */
const TEMPLATE_SEATS = [
  seat('President', false),
  seat('Vice president', false),
  seat('Treasurer', false),
  seat('Secretary', false),
  seat('Director 1', true),
  seat('Director 2', true),
  seat('Director 3', true),
  seat(VACANT_SEAT.name, true),
];

describe('who holds which seat', () => {
  test('every seat but the added voting one is given, each teammate one voting seat at most', () => {
    const terms = termsToStart(TEMPLATE_SEATS, IDS);
    expect(terms.map((t) => [t.seatName, t.userId])).toEqual([
      ['President', 'u-owner'],
      ['Vice president', 'u-alex'],
      ['Treasurer', 'u-john'],
      ['Secretary', 'u-mia'],
      ['Director 1', 'u-owner'],
      ['Director 2', 'u-alex'],
      ['Director 3', 'u-john'],
    ]);
    const voting = new Set(TEMPLATE_SEATS.filter((s) => s.voting).map((s) => s.id));
    const votingHolders = terms.filter((t) => voting.has(t.seatId)).map((t) => t.userId);
    expect(new Set(votingHolders).size).toBe(votingHolders.length);
    expect(SEAT_PLAN.filter((p) => p.holder === null).map((p) => p.seat)).toEqual([
      VACANT_SEAT.name,
    ]);
  });

  test('running again starts no term: held, archived and missing seats are passed over', () => {
    const held = TEMPLATE_SEATS.map((s) => ({ ...s, holder: { userId: 'someone' } }));
    expect(termsToStart(held, IDS)).toEqual([]);
    const archived = TEMPLATE_SEATS.map((s) => ({ ...s, archivedAt: '2026-01-01T00:00:00Z' }));
    expect(termsToStart(archived, IDS)).toEqual([]);
    const onlyOne = [seat('director 2', true)];
    expect(termsToStart(onlyOne, IDS)).toEqual([
      { seatId: 's-director 2', seatName: 'director 2', userId: 'u-alex' },
    ]);
  });

  test('the board’s workspace is known by its slug or its name', () => {
    expect(isBoardWorkspace({ slug: 'robis-board', name: 'Anything' })).toBe(true);
    expect(isBoardWorkspace({ slug: 'robis-board-2', name: 'Robis board' })).toBe(true);
    expect(isBoardWorkspace({ slug: 'engineering', name: 'Engineering' })).toBe(false);
  });
});

/** Thursday 31 December 2026, local time. */
const at = (hour: number, minute = 0) => new Date(2026, 11, 31, hour, minute);

describe('when the board meets', () => {
  test('the next meeting is two hours after the next whole hour, or tomorrow at ten when late', () => {
    expect(nextMeetingStart(at(9, 20))).toEqual(new Date(2026, 11, 31, 12));
    expect(nextMeetingStart(at(14, 0))).toEqual(new Date(2026, 11, 31, 17));
    expect(nextMeetingStart(at(14, 1))).toEqual(new Date(2026, 11, 31, 17));
    expect(nextMeetingStart(at(15, 5))).toEqual(new Date(2027, 0, 1, 10));
    expect(nextMeetingStart(at(23, 30))).toEqual(new Date(2027, 0, 1, 10));
  });

  test('the last meeting is a weekday morning about four weeks ago, inside the terms', () => {
    for (let offset = 0; offset < 7; offset++) {
      const now = new Date(2026, 11, 31 + offset, 15);
      const last = lastMeetingStart(now);
      expect([1, 2, 3, 4, 5]).toContain(last.getDay());
      expect(last.getHours()).toBe(10);
      expect(last.getTime()).toBeGreaterThan(localMidnight(now, -TERMS_BEGAN_DAYS_AGO).getTime());
      expect(last.getTime()).toBeLessThan(passedResolutionAt(now).getTime());
      expect(passedResolutionAt(now).getTime()).toBeLessThan(localMidnight(now).getTime());
    }
  });
});

describe('the board’s words', () => {
  const words = JSON.stringify(content);

  test('no em or en dashes, and no straight apostrophes in the prose', () => {
    expect(/[\u2013\u2014]/.test(words)).toBe(false);
    expect(/[A-Za-z]'[A-Za-z]/.test(words)).toBe(false);
  });

  test('everything fits what the API takes', () => {
    for (const d of content.DELEGATIONS) {
      expect(d.what.length).toBeLessThanOrEqual(120);
      expect((d.limit ?? '').length).toBeLessThanOrEqual(60);
      expect(d.sourceText.length).toBeLessThanOrEqual(200);
    }
    for (const item of [...content.NEXT_AGENDA, ...content.LAST_AGENDA]) {
      expect(item.title.length).toBeLessThanOrEqual(200);
      expect((item.notes ?? '').length).toBeLessThanOrEqual(1000);
      expect(item.consent && item.closed).toBeFalsy();
    }
    const agendaMinutes = content.NEXT_AGENDA.reduce((sum, item) => sum + item.minutes, 0);
    expect(agendaMinutes).toBeLessThanOrEqual(content.BOARD_MEETING_MINUTES);
    expect(content.PROXY_INSTRUCTIONS.length).toBeLessThanOrEqual(500);
    for (const motion of content.LAST_MOTIONS) {
      expect(motion.mover).not.toBe(motion.seconder);
      expect((motion.declares?.note ?? '').length).toBeLessThanOrEqual(280);
      if (motion.declares) expect(motion.votes[motion.declares.who]).toBeUndefined();
    }
    for (const risk of content.RISKS) {
      for (const rating of [risk.likelihood, risk.impact]) {
        expect(rating).toBeGreaterThanOrEqual(1);
        expect(rating).toBeLessThanOrEqual(5);
      }
    }
  });

  test('every paper named on an agenda, a committee or the papers list is written', () => {
    const titles = new Set(content.BOARD_DOCUMENTS.map((d) => d.title));
    const named = [
      ...content.NEXT_PAPERS,
      ...content.NEXT_AGENDA.flatMap((item) => item.paper ?? []),
      ...content.LAST_AGENDA.flatMap((item) => item.paper ?? []),
      ...content.COMMITTEES.map((c) => c.terms),
      ...Object.values(content.PAPERS_READ).flat(),
    ];
    for (const title of named) expect(titles.has(title)).toBe(true);
  });

  test('survey answers match their questions', () => {
    const count = (plan: content.SurveyPlan, kind: 'rating' | 'text') =>
      plan.questions.filter((q) => q.kind === kind).length;
    const sets = [
      [content.SELF_EVALUATION, Object.values(content.SELF_EVALUATION_ANSWERS)],
      [content.MEETING_REVIEW, Object.values(content.MEETING_REVIEW_ANSWERS)],
    ] as const;
    for (const [plan, answers] of sets) {
      for (const given of answers) {
        expect(given?.ratings.length).toBe(count(plan, 'rating'));
        expect(given?.texts.length).toBe(count(plan, 'text'));
        for (const rating of given?.ratings ?? []) expect(rating >= 1 && rating <= 5).toBe(true);
      }
    }
    expect(Object.keys(content.MEETING_REVIEW_ANSWERS).length).toBeGreaterThanOrEqual(3);
  });
});
