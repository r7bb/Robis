import { describe, expect, test } from 'bun:test';
import {
  BRIEF_DOCUMENTS,
  BRIEF_TERM_NEW_DAYS,
  briefSnippets,
  keyDocuments,
  seatTermIsNew,
  type WelcomeBrief,
} from '@robis/shared';
import {
  briefHrefs,
  seatOffersBrief,
} from '@robis/web/features/welcome-brief/welcome-brief-model.ts';

/**
 * The welcome brief's shaping, without a database (X2): when a seat's term
 * counts as new, which documents are key, and the lines the optional
 * summary is given, which must be the brief's own items and nothing more.
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('a new term', () => {
  const today = '2026-12-29';

  test('is new from its first day until the days run out', () => {
    expect(seatTermIsNew({ startsOn: today, endsOn: '2027-12-28' }, today)).toBe(true);
    expect(seatTermIsNew({ startsOn: '2026-12-01', endsOn: '2027-11-30' }, today)).toBe(true);
    // Started 29 days ago: still new; 30 days ago: not any more.
    expect(BRIEF_TERM_NEW_DAYS).toBe(30);
    expect(seatTermIsNew({ startsOn: '2026-11-30', endsOn: '2027-11-29' }, today)).toBe(true);
    expect(seatTermIsNew({ startsOn: '2026-11-29', endsOn: '2027-11-28' }, today)).toBe(false);
  });

  test('one still to come is new; one already over is not', () => {
    expect(seatTermIsNew({ startsOn: '2027-01-05', endsOn: '2028-01-04' }, today)).toBe(true);
    expect(seatTermIsNew({ startsOn: '2026-12-20', endsOn: '2026-12-28' }, today)).toBe(false);
  });
});

describe('key documents', () => {
  const doc = (n: number, favourites: number, updatedAt: string) => ({
    id: id(n),
    title: `Doc ${n}`,
    favourites,
    updatedAt,
  });

  test('the most kept first, then the latest changed, leaving out what is named elsewhere', () => {
    const picked = keyDocuments(
      [
        doc(1, 0, '2026-12-28T10:00:00Z'),
        doc(2, 3, '2026-12-01T10:00:00Z'),
        doc(3, 3, '2026-12-20T10:00:00Z'),
        doc(4, 9, '2026-12-25T10:00:00Z'),
      ],
      new Set([id(4)]),
    );
    expect(picked.map((d) => d.title)).toEqual(['Doc 3', 'Doc 2', 'Doc 1']);
  });

  test('never more than the brief shows', () => {
    const many = Array.from({ length: 12 }, (_, n) => doc(n + 1, n, '2026-12-01T00:00:00Z'));
    expect(keyDocuments(many, new Set())).toHaveLength(BRIEF_DOCUMENTS);
  });
});

describe('what the summary is given', () => {
  const brief: WelcomeBrief = {
    charter: { documentId: id(1), title: 'How we work' },
    mySeats: [
      {
        id: id(2),
        name: 'Treasurer',
        startsOn: '2026-12-29',
        endsOn: '2027-12-28',
        state: 'current',
        isNew: true,
        binder: { id: id(3), title: 'Binder: Treasurer' },
        owns: {
          issues: [{ id: id(4), key: 'EV-2', title: 'Pay the DJ', status: 'TODO' }],
          decisions: [],
          documents: [],
        },
        delegations: [],
      },
    ],
    decisions: [
      { id: id(5), key: 'D-3', title: 'Budget', decidedAt: '2026-12-01T00:00:00Z', dissent: 2 },
      { id: id(6), key: 'D-4', title: 'Thursdays', decidedAt: '2026-12-02T00:00:00Z', dissent: 0 },
    ],
    boards: [{ id: id(7), key: 'EV', name: 'Events', open: 3, inProgress: 1 }],
    meetings: [{ id: id(8), title: 'General meeting', nextStartsAt: '2027-01-04T18:00:00Z' }],
    documents: [{ id: id(9), title: 'Handbook', favourites: 2 }],
    seats: [
      { id: id(2), name: 'Treasurer', holderId: id(20), holderName: 'Dana' },
      { id: id(10), name: 'Secretary', holderId: null, holderName: null },
    ],
    dues: {
      payingSeat: 'Treasurer',
      periods: [
        {
          id: id(11),
          name: 'Spring term',
          amountMinor: 1500,
          currency: 'GBP',
          dueOn: null,
          mine: { status: 'paid', markedAt: '2026-10-03T10:00:00Z' },
        },
      ],
    },
    attendanceExpectation: 60,
    serviceHoursGoal: 20,
    budgets: [
      {
        id: id(12),
        name: 'Spring 2027',
        startsOn: '2026-12-01',
        endsOn: '2027-05-31',
        currency: 'GBP',
        plannedSpendingMinor: 50_000,
        remainingMinor: 12_000,
        plannedIncomeMinor: 80_000,
        collectedMinor: 30_000,
      },
    ],
  };

  test('the term’s budget is never a line to summarise', () => {
    const text = JSON.stringify(briefSnippets(brief));
    expect(text).not.toContain('Spring 2027');
    expect(text).not.toContain(id(12));
  });

  test('the reader’s own dues are never a line to summarise', () => {
    const text = JSON.stringify(briefSnippets(brief));
    expect(text).not.toContain('Spring term');
    expect(text).not.toContain(id(11));
  });

  test('the club’s service hours goal is never a line to summarise', () => {
    const text = JSON.stringify(briefSnippets(brief)).toLowerCase();
    expect(text).not.toContain('hour');
    expect(text).not.toContain('goal');
  });

  test('one line per item, under the item’s own id, with titles and counts only', () => {
    const lines = briefSnippets(brief);
    expect(lines.map((line) => line.id)).toEqual([
      id(1),
      id(2),
      id(3),
      id(4),
      id(5),
      id(6),
      id(7),
      id(8),
      id(9),
      id(10),
    ]);
    const text = (n: number) => lines.find((line) => line.id === id(n))?.text;
    expect(text(5)).toBe('D-3 Budget (dissent recorded: 2)');
    expect(text(6)).toBe('D-4 Thursdays');
    expect(text(7)).toBe('Events: 3 open, 1 in progress');
    expect(text(8)).toBe('General meeting, 2027-01-04 18:00 UTC');
    expect(text(10)).toBe('Secretary: vacant');
  });

  test('every item a summary point may cite links to its own page', () => {
    const hrefs = briefHrefs('ws', brief);
    for (const line of briefSnippets(brief)) expect(hrefs.has(line.id)).toBe(true);
    expect(hrefs.get(id(5))).toBe(`/workspaces/ws/decisions/${id(5)}`);
    expect(hrefs.get(id(7))).toBe(`/workspaces/ws/projects/${id(7)}`);
    expect(hrefs.get(id(8))).toBe(`/workspaces/ws/meetings#meeting-${id(8)}`);
    expect(hrefs.get(id(10))).toBe(`/workspaces/ws/seats/${id(10)}`);
  });

  test('an empty brief gives nothing to summarise', () => {
    expect(
      briefSnippets({
        charter: null,
        mySeats: [],
        decisions: [],
        boards: [],
        meetings: [],
        documents: [],
        seats: [],
        dues: { payingSeat: null, periods: [] },
        attendanceExpectation: null,
        serviceHoursGoal: null,
        budgets: [],
      }),
    ).toEqual([]);
  });
});

describe('a seat’s page offers the brief', () => {
  const today = '2026-12-29';
  const me = id(30);
  const term = (userId: string, startsOn: string, endsOn: string, state: string) => ({
    userId,
    startsOn,
    endsOn,
    state,
  });

  test('to its holder while the term is new, or to whoever takes it up next', () => {
    expect(seatOffersBrief([term(me, '2026-12-20', '2027-12-19', 'current')], me, today)).toBe(
      true,
    );
    expect(seatOffersBrief([term(me, '2027-01-10', '2028-01-09', 'upcoming')], me, today)).toBe(
      true,
    );
  });

  test('not to anyone else, nor once the term has settled in or ended', () => {
    const current = term(id(31), '2026-12-20', '2027-12-19', 'current');
    expect(seatOffersBrief([current], me, today)).toBe(false);
    expect(seatOffersBrief([term(me, '2026-09-01', '2027-08-31', 'current')], me, today)).toBe(
      false,
    );
    expect(seatOffersBrief([term(me, '2026-12-01', '2026-12-28', 'past')], me, today)).toBe(false);
    // A holder who is no longer a member: their term reads as past, whatever its days.
    expect(seatOffersBrief([term(me, '2026-12-20', '2027-12-19', 'past')], me, today)).toBe(false);
    expect(seatOffersBrief([term(me, '2026-12-20', '2027-12-19', 'current')], null, today)).toBe(
      false,
    );
  });
});
