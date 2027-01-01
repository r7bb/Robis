import { describe, expect, test } from 'bun:test';
import {
  type NextMeeting,
  nextMeetings,
  type PaperRow,
  papersToRead,
} from '@robis/api/meeting-papers-day';
import { translate } from '@robis/web/lib/i18n/translate.ts';

/** Your day's papers to read, without the database: which start, and which papers. */

const NOW = new Date('2027-01-04T09:00:00Z');
const HOUR = 3_600_000;

const occurrence = (
  id: string,
  hoursFromNow: number,
  myResponse: NextMeeting['myResponse'] = 'pending',
): NextMeeting => ({
  id,
  title: `Meeting ${id}`,
  startsAt: new Date(NOW.getTime() + hoursFromNow * HOUR),
  workspaceId: 'ws',
  workspaceName: 'Harbour Trust',
  myResponse,
});

const paper = (
  meetingId: string,
  documentId: string,
  readByMe = false,
  changed = false,
): PaperRow => ({
  meetingId,
  documentId,
  title: `Paper ${documentId}`,
  readByMe,
  changed,
});

describe('nextMeetings', () => {
  test('keeps each meeting once, at its first start from now, soonest first', () => {
    const next = nextMeetings(
      [occurrence('weekly', 24 * 7 + 2), occurrence('one', 5), occurrence('weekly', 2)],
      NOW,
    );
    expect(next.map((m) => [m.id, m.startsAt.getTime() - NOW.getTime()])).toEqual([
      ['weekly', 2 * HOUR],
      ['one', 5 * HOUR],
    ]);
  });

  test('a start already past gives way to the next week; a declined meeting is left out', () => {
    const next = nextMeetings(
      [
        occurrence('under-way', -0.5),
        occurrence('under-way', 24 * 7 - 0.5),
        occurrence('declined', 1, 'no'),
        occurrence('maybe', 3, 'maybe'),
      ],
      NOW,
    );
    expect(next.map((m) => m.id)).toEqual(['maybe', 'under-way']);
  });

  test('a meeting starting this very minute is still listed', () => {
    expect(nextMeetings([occurrence('now', 0)], NOW).map((m) => m.id)).toEqual(['now']);
  });
});

describe('papersToRead', () => {
  test('lists the unread papers in order with the count of all, dropping meetings with none left', () => {
    const upcoming = [occurrence('a', 1), occurrence('b', 2), occurrence('c', 3)];
    const papers = [
      paper('b', 'b2'),
      paper('a', 'a1', true),
      paper('b', 'b1', true),
      paper('b', 'b3'),
      paper('a', 'a2', true),
    ];
    const listed = papersToRead(upcoming, papers, 10);
    expect(listed).toEqual([
      {
        meetingId: 'b',
        workspaceId: 'ws',
        workspaceName: 'Harbour Trust',
        title: 'Meeting b',
        startsAt: upcoming[1]!.startsAt,
        unread: [
          { documentId: 'b2', title: 'Paper b2', changed: false },
          { documentId: 'b3', title: 'Paper b3', changed: false },
        ],
        total: 3,
      },
    ]);
  });

  test('says which unread papers are back because their words changed since read', () => {
    const upcoming = [occurrence('a', 1)];
    const papers = [paper('a', 'a1', false, true), paper('a', 'a2'), paper('a', 'a3', true)];
    expect(papersToRead(upcoming, papers, 10)[0]?.unread).toEqual([
      { documentId: 'a1', title: 'Paper a1', changed: true },
      { documentId: 'a2', title: 'Paper a2', changed: false },
    ]);
  });

  test('keeps the meetings’ order and stops at the limit', () => {
    const upcoming = [occurrence('a', 1), occurrence('b', 2), occurrence('c', 3)];
    const papers = [paper('c', 'c1'), paper('b', 'b1'), paper('a', 'a1')];
    expect(papersToRead(upcoming, papers, 2).map((m) => m.meetingId)).toEqual(['a', 'b']);
    expect(papersToRead(upcoming, [], 10)).toEqual([]);
  });
});

describe('a changed paper on Your day', () => {
  test('is named as changed since you read it, in English and Spanish', () => {
    expect(translate('en', 'meetingPapers.day.changedTitle', { title: 'Accounts' })).toBe(
      'Accounts (changed since you read it)',
    );
    expect(translate('es', 'meetingPapers.day.changedTitle', { title: 'Cuentas' })).toBe(
      'Cuentas (cambió desde que lo leíste)',
    );
  });
});
