import { describe, expect, test } from 'bun:test';
import { ATTENDANCE_DAYS_MAX, ATTENDANCE_DEFAULT_DAYS } from '@robis/shared';
import {
  attendanceCsv,
  attendanceCsvName,
  belowMentions,
  defaultRange,
  expectationCounts,
  filterByExpectation,
  ownMeetings,
  parseExpectation,
  rangeProblem,
  sharePercent,
  shareWords,
  sortedLines,
  standingOf,
} from '@robis/web/features/attendance/attendance-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { addDays } from '@robis/web/lib/due-date.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { SEATS_TABS } from '@robis/web/lib/page-tabs.ts';

/**
 * The attendance record without React: the range it opens on, which
 * ranges may be asked for, everyone most often present first, each share
 * as a whole percent, how each stands against the attendance expectation,
 * and the CSV a keeper downloads.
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
    expect(rows[0]).toBe('Name,Username,Present,Meetings,Share (%),Meets the expectation');
    // No expectation set: the last column is empty.
    expect(rows.slice(1)).toEqual([
      'Eli,eli,4,6,67,',
      'Ola,ola,2,6,33,',
      'sam,sam,2,6,33,',
      'Ada,ada,0,6,0,',
    ]);
  });

  test('a name a spreadsheet would run as a formula is kept as text', () => {
    const csv = attendanceCsv(
      [{ id: 'x', name: '=HYPERLINK("x")', username: 'odd', present: 1 }],
      2,
      'en',
    );
    expect(csv.split('\r\n')[1]).toBe(`"'=HYPERLINK(""x"")",odd,1,2,50,`);
  });

  test('the header follows the reader’s language', () => {
    expect(attendanceCsv([], 0, 'es')).toBe(
      'Nombre,Usuario,Presente,Reuniones,Proporción (%),Cumple la asistencia esperada\r\n',
    );
  });

  test('with nobody listed it is the header alone, ending in a line break', () => {
    expect(attendanceCsv([], 3, 'en')).toBe(
      'Name,Username,Present,Meetings,Share (%),Meets the expectation\r\n',
    );
  });

  test('with an expectation set, says Yes or No for each, in the reader’s language', () => {
    const sorted = sortedLines(lines);
    const english = attendanceCsv(sorted, 6, 'en', 50).trimEnd().split('\r\n');
    expect(english.slice(1)).toEqual([
      'Eli,eli,4,6,67,Yes',
      'Ola,ola,2,6,33,No',
      'sam,sam,2,6,33,No',
      'Ada,ada,0,6,0,No',
    ]);
    const spanish = attendanceCsv(sorted, 6, 'es', 50).trimEnd().split('\r\n');
    expect(spanish.map((row) => row.split(',').at(-1))).toEqual([
      'Cumple la asistencia esperada',
      'Sí',
      'No',
      'No',
      'No',
    ]);
  });
});

describe('the attendance expectation', () => {
  test('the @names below it, in order, ready for a reminder', () => {
    const lines = [
      { id: '1', name: 'Ana', username: 'ana', present: 5 },
      { id: '2', name: 'Ben', username: 'ben', present: 2 },
      { id: '3', name: 'Cy', username: 'cy', present: 1 },
    ];
    expect(belowMentions(lines, 5, 60)).toBe('@ben @cy');
    expect(belowMentions(lines, 5, 20)).toBe('');
    expect(belowMentions(lines, 5, null)).toBe('');
    // No meetings in range: nobody is below.
    expect(belowMentions(lines, 0, 60)).toBe('');
  });

  test('meets it at exactly the share asked, compared in whole numbers', () => {
    // 3 of 5 is 60%: meets 60, not 61.
    expect(standingOf(3, 5, 60)).toBe('meets');
    expect(standingOf(3, 5, 61)).toBe('below');
    // 2 of 5 is 40%: below 41, meets 40.
    expect(standingOf(2, 5, 41)).toBe('below');
    expect(standingOf(2, 5, 40)).toBe('meets');
    // 2 of 3 rounds to 67% on screen, yet is below 67: no rounding moves the line.
    expect(sharePercent(2, 3)).toBe(67);
    expect(standingOf(2, 3, 67)).toBe('below');
    expect(standingOf(2, 3, 66)).toBe('meets');
    expect(standingOf(6, 6, 100)).toBe('meets');
    expect(standingOf(5, 6, 100)).toBe('below');
    expect(standingOf(0, 6, 1)).toBe('below');
  });

  test('with no meetings in the range nobody is below it', () => {
    expect(standingOf(0, 0, 100)).toBe('meets');
    expect(standingOf(0, 0, 1)).toBe('meets');
  });

  test('with no expectation set there is no standing at all', () => {
    expect(standingOf(0, 6, null)).toBeNull();
    expect(standingOf(6, 6, null)).toBeNull();
  });

  test('counts everyone and those below it, for the filter', () => {
    expect(expectationCounts(lines, 6, 50)).toEqual({ all: 4, below: 3 });
    expect(expectationCounts(lines, 6, 30)).toEqual({ all: 4, below: 1 });
    expect(expectationCounts(lines, 6, null)).toEqual({ all: 4, below: 0 });
    expect(expectationCounts(lines, 0, 100)).toEqual({ all: 4, below: 0 });
    expect(expectationCounts([], 6, 50)).toEqual({ all: 0, below: 0 });
  });

  test('the filter shows everyone, or those below it in the order given, in a new list', () => {
    const sorted = sortedLines(lines);
    const everyone = filterByExpectation(sorted, 6, 50, 'all');
    expect(everyone).toEqual(sorted);
    expect(everyone).not.toBe(sorted);
    expect(filterByExpectation(sorted, 6, 50, 'below').map((line) => line.name)).toEqual([
      'Ola',
      'sam',
      'Ada',
    ]);
    expect(filterByExpectation(sorted, 6, null, 'below')).toEqual([]);
  });

  test('the field takes a whole number from 1 to 100 and nothing else', () => {
    expect(parseExpectation('60')).toBe(60);
    expect(parseExpectation(' 1 ')).toBe(1);
    expect(parseExpectation('100')).toBe(100);
    for (const typed of ['', '0', '101', '50.5', '-5', '+5', '1e2', 'sixty', '60%', '0100']) {
      expect({ typed, value: parseExpectation(typed) }).toEqual({ typed, value: null });
    }
  });

  test('the trail says what was set, or that it was cleared, in each language', () => {
    const set = { percent: 60 };
    expect(describeEvent('workspace.attendance_expectation_set', set)).toBe(
      'asked members to be at 60 per cent of meetings',
    );
    expect(describeEvent('workspace.attendance_expectation_set', { percent: null })).toBe(
      'cleared the attendance expectation',
    );
    expect(describeEvent('workspace.attendance_expectation_set', set, 'es')).toBe(
      'pidió a los miembros ir al 60 por ciento de las reuniones',
    );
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
  test('Attendance is a tab after Dues and the budget', () => {
    expect(SEATS_TABS.map((tab) => tab.path).slice(-5, -2)).toEqual([
      'seats/dues',
      'seats/budget',
      'seats/attendance',
    ]);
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
