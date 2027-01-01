import { describe, expect, test } from 'bun:test';
import {
  contracts,
  meetingsChanged,
  meetingsToCheck,
  PAPERS_CHANGED_CHECKED,
  type SentMeeting,
} from '@robis/shared';
import { papersChangedTitle } from '@robis/web/features/meetings/papers/papers-changed-model.ts';
import { papersHref } from '@robis/web/features/meetings/papers/papers-to-send-model.ts';

/**
 * The organiser's changed papers nudge on Your day, without a database:
 * which sent meetings are checked and in what order, which are listed,
 * where its link opens, and what its row says in English and Spanish.
 */

const now = new Date('2027-01-05T12:00:00Z');
const HOUR = 3_600_000;

const sentMeeting = (meetingId: string, hoursAhead: number): SentMeeting => ({
  meetingId,
  startsAt: new Date(now.getTime() + hoursAhead * HOUR),
});

describe('which meetings are checked', () => {
  test('checks ten meetings at most', () => {
    expect(PAPERS_CHANGED_CHECKED).toBe(10);
  });

  test('only those with a sent paper, soonest first, a tie by id', () => {
    const coming = [
      sentMeeting('c', 72),
      sentMeeting('a', 24),
      sentMeeting('none', 12),
      sentMeeting('b', 24),
    ];
    const checked = meetingsToCheck(coming, new Set(['a', 'b', 'c']));
    expect(checked.map((meeting) => meeting.meetingId)).toEqual(['a', 'b', 'c']);
  });

  test('the soonest ten, before any words are read', () => {
    const coming = Array.from({ length: 14 }, (_, i) =>
      sentMeeting(`m${String(i).padStart(2, '0')}`, 100 - i),
    );
    const checked = meetingsToCheck(coming, new Set(coming.map((meeting) => meeting.meetingId)));
    expect(checked).toHaveLength(PAPERS_CHANGED_CHECKED);
    expect(checked[0]?.meetingId).toBe('m13');
    expect(checked.map((meeting) => meeting.meetingId)).not.toContain('m00');
  });

  test('leaves what it was given as it was', () => {
    const coming = [sentMeeting('b', 48), sentMeeting('a', 24)];
    meetingsToCheck(coming, new Set(['a', 'b']));
    expect(coming.map((meeting) => meeting.meetingId)).toEqual(['b', 'a']);
  });
});

describe('which meetings are listed', () => {
  test('those with a paper changed, in order, with how many', () => {
    const checked = [sentMeeting('a', 24), sentMeeting('b', 48), sentMeeting('c', 72)];
    const listed = meetingsChanged(
      checked,
      new Map([
        ['c', 3],
        ['a', 1],
        ['b', 0],
      ]),
    );
    expect(listed.map(({ meetingId, changed }) => ({ meetingId, changed }))).toEqual([
      { meetingId: 'a', changed: 1 },
      { meetingId: 'c', changed: 3 },
    ]);
  });

  test('none when nothing changed', () => {
    expect(meetingsChanged([sentMeeting('a', 24)], new Map())).toEqual([]);
  });

  test('the route is a person’s own, with no workspace in its path', () => {
    const route = contracts['meetingPapers.changedMine'];
    expect(route.method).toBe('GET');
    expect(route.path).toBe('/me/papers-changed');
  });
});

describe('where its link opens', () => {
  test('at the meeting’s papers, where Tell people it changed is', () => {
    expect(papersHref({ workspaceId: 'w1', meetingId: 'm1' })).toBe(
      '/workspaces/w1/meetings#papers-m1',
    );
  });
});

describe('what the row says', () => {
  test.each([
    ['en', 1, 'Board, January', '1 paper changed since you sent the papers for Board, January'],
    ['en', 3, 'Board, January', '3 papers changed since you sent the papers for Board, January'],
    [
      'es',
      1,
      'Junta, enero',
      '1 documento ha cambiado desde que enviaste la documentación de Junta, enero',
    ],
    [
      'es',
      3,
      'Junta, enero',
      '3 documentos han cambiado desde que enviaste la documentación de Junta, enero',
    ],
  ] as const)('%s, %d changed: %s', (locale, changed, meetingTitle, expected) => {
    expect(papersChangedTitle({ changed, meetingTitle }, locale)).toBe(expected);
  });

  test('English by default', () => {
    expect(papersChangedTitle({ changed: 2, meetingTitle: 'Board' })).toBe(
      '2 papers changed since you sent the papers for Board',
    );
  });

  test('never a dash or a middle dot', () => {
    for (const locale of ['en', 'es'] as const) {
      const title = papersChangedTitle({ changed: 2, meetingTitle: 'Board' }, locale);
      expect(title).not.toMatch(/[\u2013\u2014\u00b7]/);
    }
  });
});
