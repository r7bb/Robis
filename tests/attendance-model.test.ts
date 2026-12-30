import { describe, expect, test } from 'bun:test';
import { ATTENDANCE_DAYS_MAX, ATTENDANCE_DEFAULT_DAYS } from '@robis/shared';
import {
  attendanceCsv,
  attendanceCsvName,
  defaultRange,
  ownMeetings,
  rangeProblem,
  sharePercent,
  shareWords,
  sortedLines,
} from '@robis/web/features/attendance/attendance-model.ts';
import { addDays } from '@robis/web/lib/due-date.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { SEATS_TABS } from '@robis/web/lib/page-tabs.ts';

/**
 * The attendance record without React: the range it opens on, which
 * ranges may be asked for, everyone most often present first, each share
 * as a whole percent, and the CSV a keeper downloads.
 */

const lines = [
  { id: 'c', name: 'sam', username: 'sam', present: 2 },
  { id: 'a', name: 'Ada', username: 'ada', present: 0 },
  { id: 'b', name: 'Eli', username: 'eli', present: 4 },
  { id: 'd', name: 'Ola', username: 'ola', present: 2 },
];

describe('the range', () => {
  test('opens on the last 120 days, to today', () => {
    expect(ATTENDANCE_DEFAULT_DAYS).toBe(120);
    expect(defaultRange('2026-12-30')).toEqual({ from: '2026-09-01', to: '2026-12-30' });
  });

  test('a range the API takes has no problem', () => {
    expect(rangeProblem({ from: '2026-09-01', to: '2026-09-01' })).toBeNull();
    const longest = addDays('2026-01-01', ATTENDANCE_DAYS_MAX);
    expect(rangeProblem({ from: '2026-01-01', to: longest })).toBeNull();
  });

  test('an empty, backwards or too long range says what is wrong', () => {
    expect(rangeProblem({ from: '', to: '2026-12-30' })).toBe('attendance.range.missing');
    expect(rangeProblem({ from: '2026-12-30', to: '2026-12-29' })).toBe(
      'attendance.range.backwards',
    );
    const tooLong = addDays('2026-01-01', ATTENDANCE_DAYS_MAX + 1);
    expect(rangeProblem({ from: '2026-01-01', to: tooLong })).toBe('attendance.range.tooLong');
  });
});

describe('sortedLines', () => {
  test('most often present first, then by name whatever its case, in a new list', () => {
    const sorted = sortedLines(lines);
    expect(sorted.map((line) => line.name)).toEqual(['Eli', 'Ola', 'sam', 'Ada']);
    expect(lines[0]?.name).toBe('sam');
  });
});

describe('shares', () => {
  test('a whole percent, rounded', () => {
    expect(sharePercent(4, 6)).toBe(67);
    expect(sharePercent(1, 3)).toBe(33);
    expect(sharePercent(6, 6)).toBe(100);
    expect(sharePercent(0, 6)).toBe(0);
  });

  test('no meetings with attendance taken is 0%, never a division by zero', () => {
    expect(sharePercent(0, 0)).toBe(0);
    expect(shareWords(0, 0)).toBe('0 of 0 · 0%');
  });

  test('in words, in the reader’s language', () => {
    expect(shareWords(4, 6)).toBe('4 of 6 · 67%');
    expect(shareWords(4, 6, 'es')).toBe('4 de 6 · 67 %');
  });
});

describe('attendanceCsv', () => {
  test('one row a person under an English header, in the order given', () => {
    const rows = attendanceCsv(sortedLines(lines), 6, 'en').trimEnd().split('\r\n');
    expect(rows[0]).toBe('Name,Username,Present,Meetings,Share (%)');
    expect(rows.slice(1)).toEqual([
      'Eli,eli,4,6,67',
      'Ola,ola,2,6,33',
      'sam,sam,2,6,33',
      'Ada,ada,0,6,0',
    ]);
  });

  test('a name a spreadsheet would run as a formula is kept as text', () => {
    const csv = attendanceCsv(
      [{ id: 'x', name: '=HYPERLINK("x")', username: 'odd', present: 1 }],
      2,
      'en',
    );
    expect(csv.split('\r\n')[1]).toBe(`"'=HYPERLINK(""x"")",odd,1,2,50`);
  });

  test('the header follows the reader’s language', () => {
    expect(attendanceCsv([], 0, 'es')).toBe('Nombre,Usuario,Presente,Reuniones,Proporción (%)\r\n');
  });

  test('with nobody listed it is the header alone, ending in a line break', () => {
    expect(attendanceCsv([], 3, 'en')).toBe('Name,Username,Present,Meetings,Share (%)\r\n');
  });
});

describe('attendanceCsvName', () => {
  test('names the file after the range', () => {
    expect(attendanceCsvName({ from: '2026-09-01', to: '2026-12-30' })).toBe(
      'attendance-2026-09-01-to-2026-12-30.csv',
    );
  });
});

describe('the page', () => {
  test('Attendance is a tab after Dues', () => {
    expect(SEATS_TABS.map((tab) => tab.path).slice(-2)).toEqual(['seats/dues', 'seats/attendance']);
  });

  test('the download button’s name for a screen reader begins with the words on it, in each language', () => {
    for (const words of [en, es]) {
      expect(words['attendance.csv.downloadFor'].startsWith(words['attendance.csv.download'])).toBe(
        true,
      );
    }
  });

  test('the copy has no dashes or straight apostrophes and claims nothing it cannot', () => {
    const words = Object.keys(en)
      .filter((key) => key.startsWith('attendance.') || key === 'nav.attendance')
      .flatMap((key) => [en[key as keyof typeof en], es[key as keyof typeof es]]);
    expect(words.length).toBeGreaterThan(20);
    for (const text of words) {
      expect(/secure|compliant|guarantee|segur|garant/i.test(text)).toBe(false);
      expect(/[\u2013\u2014]/.test(text)).toBe(false);
      expect(text).not.toContain("'");
    }
  });
});

describe('a member’s own meetings', () => {
  test('each meeting with attendance taken, earliest first, marked present or not', () => {
    const meetings = [
      { id: 'a', title: 'Opening debate', startsAt: '2026-09-10T18:00:00Z' },
      { id: 'b', title: 'Motion night', startsAt: '2026-10-15T18:00:00Z' },
      { id: 'c', title: 'Final', startsAt: '2026-12-20T23:30:00Z' },
    ];
    expect(ownMeetings(meetings, ['c', 'a']).map((m) => [m.title, m.present])).toEqual([
      ['Opening debate', true],
      ['Motion night', false],
      ['Final', true],
    ]);
    expect(ownMeetings(meetings, [])).toEqual(meetings.map((m) => ({ ...m, present: false })));
  });
});
