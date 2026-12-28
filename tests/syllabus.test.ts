import { describe, expect, test } from 'bun:test';
import {
  checkinPlanOf,
  MILESTONES_PER_BOARD,
  parseSyllabus,
  SYLLABUS_ICS_MAX,
  SYLLABUS_ITEMS_MAX,
  SYLLABUS_LINE_MAX,
  SYLLABUS_PROBLEMS_MAX,
  SYLLABUS_TEXT_MAX,
  SYLLABUS_TITLE_MAX,
  scheduleChanges,
  syllabusFromIcs,
} from '@robis/shared';

/**
 * A course's schedule from plain text or a calendar file: dates in the
 * ways people write them, check in rounds told from milestones, problems
 * named by line, and the caps that keep a hostile paste or file small.
 */

const TODAY = '2026-12-28';
const read = (text: string) => parseSyllabus(text, TODAY);

describe('reading dates', () => {
  test('ISO, day month year, and month day year are read', () => {
    const { items, problems } = read(
      ['2027-02-03 Proposal', '17 Feb 2027 Prototype', 'March 3, 2027: Final demo'].join('\n'),
    );
    expect(problems).toEqual([]);
    expect(items).toEqual([
      { line: 1, on: '2027-02-03', kind: 'milestone', title: 'Proposal' },
      { line: 2, on: '2027-02-17', kind: 'milestone', title: 'Prototype' },
      { line: 3, on: '2027-03-03', kind: 'milestone', title: 'Final demo' },
    ]);
  });

  test('a date without a year takes the nearest year after the line above, or today', () => {
    // A line a little before the one above stays in its year (a list out of
    // order), and a month further back rolls on to the next.
    const { items } = read(
      ['Feb 3 Proposal', 'Mar 3 Demo', 'Feb 10 Check in', 'Apr 20 Report', 'Jan 5 Retake'].join(
        '\n',
      ),
    );
    expect(items.map((item) => item.on)).toEqual([
      '2027-02-03',
      '2027-02-10',
      '2027-03-03',
      '2027-04-20',
      '2028-01-05',
    ]);
    // A date a little before today is this term's, not next year's.
    expect(read('Dec 1 Kick off').items[0]?.on).toBe('2026-12-01');
  });

  test('a weekday first, Spanish months and separators are read past', () => {
    const { items, problems } = read(
      [
        'Wed 3 Feb 2027 - Proposal',
        'miércoles 10 de febrero de 2027 | Entrega',
        'Feb. 24th 2027, Demo',
      ].join('\n'),
    );
    expect(problems).toEqual([]);
    expect(items.map((item) => [item.on, item.title])).toEqual([
      ['2027-02-03', 'Proposal'],
      ['2027-02-10', 'Entrega'],
      ['2027-02-24', 'Demo'],
    ]);
  });

  test('items come back in date order with their own line', () => {
    const { items } = read(['2027-03-01 Later', '2027-02-01 Sooner'].join('\n'));
    expect(items.map((item) => [item.line, item.title])).toEqual([
      [2, 'Sooner'],
      [1, 'Later'],
    ]);
  });
});

describe('check in rounds and milestones', () => {
  test('a line starting Check in or Revisión is a check in round', () => {
    const { items } = read(
      [
        '2027-02-01 Check in',
        '2027-02-15 check-in 2',
        '2027-03-01 Revisión de equipo',
        '2027-03-02 Checking the brief',
      ].join('\n'),
    );
    expect(items.map((item) => item.kind)).toEqual(['checkin', 'checkin', 'checkin', 'milestone']);
  });

  test('blank lines and # notes are skipped', () => {
    const { items, problems } = read('# Spring term\n\n2027-02-01 Proposal\n   \n');
    expect(problems).toEqual([]);
    expect(items).toHaveLength(1);
  });
});

describe('problems by line', () => {
  test('each bad line is named with what is wrong, and the good ones still read', () => {
    const { items, problems } = read(
      [
        'Proposal soon',
        '2027-02-30 Not a day',
        '2027-03-01',
        `2027-03-02 ${'x'.repeat(SYLLABUS_TITLE_MAX + 1)}`,
        `2027-03-03 ${'y'.repeat(SYLLABUS_LINE_MAX)}`,
        '2027-03-04 Demo',
        '2027-03-05 demo',
        '2027-03-06 Check in',
        '2027-03-06 Check in again',
        'Feb 30 Nope',
        '2207-01-01 A typo year',
      ].join('\n'),
    );
    expect(problems).toEqual([
      { line: 1, problem: 'no_date' },
      { line: 2, problem: 'bad_date' },
      { line: 3, problem: 'no_title' },
      { line: 4, problem: 'title_too_long' },
      { line: 5, problem: 'line_too_long' },
      { line: 7, problem: 'same_title' },
      { line: 9, problem: 'same_day' },
      { line: 10, problem: 'bad_date' },
      { line: 11, problem: 'bad_date' },
    ]);
    expect(items.map((item) => item.title)).toEqual(['Demo', 'Check in']);
  });

  test('more items than the cap is a problem at the first one over', () => {
    // Check in rounds on days of their own, so only the item cap is met.
    const day = (at: number) =>
      `2027-${String(1 + Math.floor(at / 28)).padStart(2, '0')}-${String(1 + (at % 28)).padStart(2, '0')}`;
    const lines = Array.from({ length: SYLLABUS_ITEMS_MAX + 5 }, (_, at) =>
      at < 30 ? `2027-01-01 Item ${at + 1}` : `${day(at)} Check in`,
    );
    const { items, problems } = read(lines.join('\n'));
    expect(items).toHaveLength(SYLLABUS_ITEMS_MAX);
    expect(problems).toEqual([{ line: SYLLABUS_ITEMS_MAX + 1, problem: 'too_many_items' }]);
  });

  test('more milestones than a board keeps is a problem, since it could never be added', () => {
    const lines = Array.from(
      { length: MILESTONES_PER_BOARD + 1 },
      (_, at) => `2027-01-01 Milestone ${at + 1}`,
    );
    const { items, problems } = read([...lines, '2027-02-01 Check in'].join('\n'));
    expect(problems).toEqual([{ line: MILESTONES_PER_BOARD + 1, problem: 'too_many_milestones' }]);
    expect(items).toHaveLength(MILESTONES_PER_BOARD + 1);
  });

  test('past the most problems worth naming, reading stops with one more', () => {
    const { problems } = read('nonsense\n'.repeat(1000));
    expect(problems).toHaveLength(SYLLABUS_PROBLEMS_MAX + 1);
    expect(problems.at(-1)).toEqual({
      line: SYLLABUS_PROBLEMS_MAX + 1,
      problem: 'too_many_problems',
    });
  });

  test('text over the cap is refused whole, before any line is read', () => {
    const { items, problems } = read('2027-01-01 A\n'.repeat(SYLLABUS_TEXT_MAX));
    expect(items).toEqual([]);
    expect(problems).toEqual([{ line: 1, problem: 'too_long' }]);
  });

  test('hidden marks and control characters are taken out of titles', () => {
    const { items } = read('2027-02-01 Pro\u200Bpos\u0007al\u202E\u0085\u2028\u061C\u{E0041}');
    expect(items[0]?.title).toBe('Proposal');
  });

  test('a long line of digits and letters is read quickly', () => {
    const started = performance.now();
    read(`${'1 '.repeat(SYLLABUS_LINE_MAX / 2 - 1)}\n`.repeat(90));
    read(`${'a'.repeat(SYLLABUS_LINE_MAX)}\n`.repeat(90));
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe('check in rhythm', () => {
  test('evenly spaced days on one weekday are kept exactly', () => {
    expect(checkinPlanOf(['2027-02-01', '2027-02-15', '2027-03-01'])).toEqual({
      since: '2027-02-01',
      weekday: 1,
      everyWeeks: 2,
      exact: true,
    });
  });

  test('uneven days take the nearest rhythm and say it is not exact', () => {
    expect(checkinPlanOf(['2027-02-01', '2027-02-15', '2027-03-08', '2027-03-22'])).toEqual({
      since: '2027-02-01',
      weekday: 1,
      everyWeeks: 2,
      exact: false,
    });
  });

  test('one day keeps the usual four weeks; none is no rhythm', () => {
    expect(checkinPlanOf(['2027-02-03'])).toEqual({
      since: '2027-02-03',
      weekday: 3,
      everyWeeks: 4,
      exact: false,
    });
    expect(checkinPlanOf([])).toBeNull();
  });

  test('days further apart than the longest rhythm are held to it', () => {
    expect(checkinPlanOf(['2027-01-04', '2027-06-07'])?.everyWeeks).toBe(12);
  });
});

describe('what adding does to a board', () => {
  test('same name moves or stays, any other is new, nothing is removed', () => {
    const changes = scheduleChanges(
      [
        { kind: 'milestone', title: 'Proposal', on: '2027-02-03' },
        { kind: 'milestone', title: 'Prototype', on: '2027-02-17' },
        { kind: 'milestone', title: 'Demo', on: '2027-03-03' },
        { kind: 'checkin', title: 'Check in', on: '2027-02-01' },
      ],
      [
        { name: 'proposal', targetOn: '2027-02-03' },
        { name: 'Prototype', targetOn: null },
        { name: 'Our own', targetOn: '2027-01-01' },
      ],
    );
    expect(changes).toEqual([
      { title: 'Proposal', on: '2027-02-03', change: 'same', from: null },
      { title: 'Prototype', on: '2027-02-17', change: 'moves', from: null },
      { title: 'Demo', on: '2027-03-03', change: 'new', from: null },
    ]);
  });
});

describe('reading a calendar file', () => {
  const ics = (...events: string[]) =>
    ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events, 'END:VCALENDAR'].join('\r\n');

  test('each event becomes a line: its first day and its title, in date order', () => {
    const { text, notes } = syllabusFromIcs(
      ics(
        'BEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20270217\r\nSUMMARY:Prototype\r\nEND:VEVENT',
        'BEGIN:VEVENT\r\nDTSTART;TZID=Europe/London:20270203T090000\r\nSUMMARY:Pro\r\n posal\\, draft\r\nBEGIN:VALARM\r\nSUMMARY:Not me\r\nEND:VALARM\r\nEND:VEVENT',
        'BEGIN:VEVENT\r\nDTSTART:20270301T233000Z\r\nSUMMARY:Check in\r\nEND:VEVENT',
      ),
      'Asia/Tokyo',
    );
    expect(notes).toEqual([]);
    // 23:30 UTC on the 1st is the 2nd in Tokyo.
    expect(text).toBe(
      ['2027-02-03 Proposal, draft', '2027-02-17 Prototype', '2027-03-02 Check in'].join('\n'),
    );
    const parsed = read(text);
    expect(parsed.problems).toEqual([]);
    expect(parsed.items.map((item) => item.kind)).toEqual(['milestone', 'milestone', 'checkin']);
  });

  test('what is left out is noted by the file’s own line', () => {
    const { text, notes } = syllabusFromIcs(
      ics(
        'BEGIN:VEVENT\r\nSUMMARY:No start\r\nEND:VEVENT',
        'BEGIN:VEVENT\r\nDTSTART:20270231\r\nSUMMARY:Bad day\r\nEND:VEVENT',
        'BEGIN:VEVENT\r\nDTSTART:20270210\r\nSTATUS:CANCELLED\r\nSUMMARY:Off\r\nEND:VEVENT',
        'BEGIN:VEVENT\r\nDTSTART:20270215\r\nRRULE:FREQ=WEEKLY;COUNT=4\r\nSUMMARY:Check in\r\nEND:VEVENT',
        'BEGIN:VEVENT\r\nDTSTART:20270220\r\nEND:VEVENT',
      ),
      'UTC',
    );
    expect(notes).toEqual([
      { line: 3, note: 'no_start' },
      { line: 7, note: 'no_start' },
      { line: 10, note: 'cancelled' },
      { line: 15, note: 'repeats' },
    ]);
    expect(text).toBe('2027-02-15 Check in\n2027-02-20');
    // The untitled one is left for the schedule reader to name.
    expect(read(text).problems).toEqual([{ line: 2, problem: 'no_title' }]);
  });

  test('a file that is not a calendar, too long, or with too many events is said so', () => {
    expect(syllabusFromIcs('hello', 'UTC').notes).toEqual([{ line: 1, note: 'not_a_calendar' }]);
    expect(syllabusFromIcs('x'.repeat(SYLLABUS_ICS_MAX + 1), 'UTC').notes).toEqual([
      { line: 1, note: 'too_long' },
    ]);
    const many = Array.from(
      { length: SYLLABUS_ITEMS_MAX + 3 },
      (_, at) => `BEGIN:VEVENT\r\nDTSTART:20270201\r\nSUMMARY:E${at}\r\nEND:VEVENT`,
    );
    const { text, notes } = syllabusFromIcs(ics(...many), 'UTC');
    expect(text.split('\n')).toHaveLength(SYLLABUS_ITEMS_MAX);
    expect(notes).toEqual([{ line: 3 + SYLLABUS_ITEMS_MAX * 4, note: 'too_many_events' }]);
  });

  test('an unknown time zone reads UTC, and unclosed or nested blocks do not hang', () => {
    const { text } = syllabusFromIcs(
      ics('BEGIN:VEVENT\r\nDTSTART:20270201T120000Z\r\nSUMMARY:Noon\r\nEND:VEVENT'),
      'Not/AZone',
    );
    expect(text).toBe('2027-02-01 Noon');
    const hostile = `BEGIN:VCALENDAR\r\n${'BEGIN:VEVENT\r\nBEGIN:X\r\n'.repeat(20_000)}`;
    // One event with a hundred thousand lines, and as many events as fit.
    const long = `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\n${'X-A:b\r\n'.repeat(100_000)}END:VEVENT`;
    const many = `BEGIN:VCALENDAR\r\n${'BEGIN:VEVENT\r\nEND:VEVENT\r\n'.repeat(60_000)}`;
    const started = performance.now();
    expect(syllabusFromIcs(hostile, 'UTC').text).toBe('');
    expect(syllabusFromIcs(long, 'UTC').notes).toEqual([{ line: 2, note: 'no_start' }]);
    expect(syllabusFromIcs(many, 'UTC').notes).toHaveLength(SYLLABUS_ITEMS_MAX + 1);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
