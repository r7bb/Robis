import { describe, expect, test } from 'bun:test';
import { DUE_READING_DEFAULT, readDueDay } from '@robis/shared';
import { dueReadingFor } from '@robis/web/features/capture/due-reading.ts';
import {
  type CaptureContext,
  type CapturePiece,
  keepAsText,
  NO_DECISIONS,
  pickFor,
  readCapture,
} from '@robis/web/features/capture/quick-add.ts';

/** Wednesday 23 December 2026, mid-morning. */
const NOW = new Date(2026, 11, 23, 10, 0);

const ctx: CaptureContext = {
  members: [
    { userId: 'u-ana', name: 'Ana López', username: 'ana' },
    { userId: 'u-ben', name: 'Ben Okafor', username: 'benji' },
    { userId: 'u-sam1', name: 'Sam Reed', username: 'sreed' },
    { userId: 'u-sam2', name: 'Sam Ortiz', username: 'sortiz' },
    { userId: 'u-zoe', name: 'Zoë Hart', username: 'zhart' },
  ],
  boards: [
    { id: 'b-web', name: 'Web', key: 'WEB' },
    { id: 'b-app', name: 'Mobile app', key: 'MOB' },
  ],
  labels: [
    { id: 'l-bug', name: 'bug' },
    { id: 'l-ux', name: 'UX' },
    { id: 'l-first', name: 'good first issue' },
  ],
  now: NOW,
  reading: DUE_READING_DEFAULT,
};
const spanish: CaptureContext = { ...ctx, reading: { ...DUE_READING_DEFAULT, spanish: true } };

const read = (typed: string, context: CaptureContext = ctx) => readCapture(typed, context);
const pieceOf = (typed: string, kind: CapturePiece['kind'], context: CaptureContext = ctx) =>
  read(typed, context).pieces.find((p) => p.kind === kind)!;

describe('the whole line read, as Todoist’s Quick Add reads it', () => {
  test('every prefix at once', () => {
    expect(read('Fix login fri @ana +Web #bug !high')).toMatchObject({
      title: 'Fix login',
      dueOn: '2026-12-25',
      assigneeId: 'u-ana',
      projectId: 'b-web',
      labelIds: ['l-bug'],
      priority: 'HIGH',
    });
  });

  test('in any order, the pieces shown in the order typed', () => {
    const one = read('!high #bug Fix login @ana +Web fri');
    expect(one).toMatchObject({
      title: 'Fix login',
      dueOn: '2026-12-25',
      assigneeId: 'u-ana',
      projectId: 'b-web',
      labelIds: ['l-bug'],
      priority: 'HIGH',
    });
    expect(one.pieces.map((p) => p.kind)).toEqual([
      'priority',
      'label',
      'assignee',
      'board',
      'due',
    ]);
  });

  test('a line with no pieces is all title', () => {
    expect(read('Fix the lift')).toMatchObject({
      title: 'Fix the lift',
      dueOn: null,
      assigneeId: null,
      projectId: null,
      labelIds: [],
      priority: null,
      pieces: [],
    });
  });

  test('nothing but pieces leaves no title, so nothing is filed', () => {
    expect(read('@ana fri !high').title).toBe('');
    expect(read('   ').title).toBe('');
  });
});

describe('@ an assignee', () => {
  test('by first name, full name or handle, whatever the case or accents', () => {
    expect(read('Call @ANA').assigneeId).toBe('u-ana');
    expect(read('Call @Ana López').assigneeId).toBe('u-ana');
    expect(read('Call @ana lopez today').assigneeId).toBe('u-ana');
    expect(read('Call @benji').assigneeId).toBe('u-ben');
    expect(read('Call @zoe').assigneeId).toBe('u-zoe');
    expect(read('Call @AnaLopez').assigneeId).toBe('u-ana');
  });

  test('a full name takes both words out; a first name leaves the next word in the title', () => {
    expect(read('Ask @ana lopez about it').title).toBe('Ask about it');
    expect(read('Ask @ana about it').title).toBe('Ask about it');
  });

  test('someone not in the workspace stays text', () => {
    expect(read('Ask @nobody about it')).toMatchObject({
      title: 'Ask @nobody about it',
      assigneeId: null,
      pieces: [],
    });
  });

  test('a name several people share stays text, with them offered', () => {
    const line = read('Ask @sam about it');
    expect(line.title).toBe('Ask @sam about it');
    expect(line.assigneeId).toBeNull();
    const choice = line.pieces[0]!;
    expect(choice).toMatchObject({ kind: 'choose', of: 'assignee' });
    expect(choice.kind === 'choose' && choice.options.map((o) => o.id)).toEqual([
      'u-sam1',
      'u-sam2',
    ]);
  });

  test('picking one of them takes it', () => {
    const choice = pieceOf('Ask @sam about it', 'choose');
    const picked = readCapture('Ask @sam about it', ctx, pickFor(NO_DECISIONS, choice, 'u-sam2'));
    expect(picked).toMatchObject({ title: 'Ask about it', assigneeId: 'u-sam2' });
  });

  test('an email address, a lone @ and an @ inside a word are never a person', () => {
    expect(read('Reply to ana@example.com')).toMatchObject({
      title: 'Reply to ana@example.com',
      assigneeId: null,
    });
    expect(read('meet @ the cafe').title).toBe('meet @ the cafe');
  });

  test('the last one typed counts; an earlier one stays as words', () => {
    expect(read('Pair @ana @benji')).toMatchObject({ title: 'Pair @ana', assigneeId: 'u-ben' });
  });

  test('punctuation after a name stays in the title', () => {
    expect(read('Ask @ana, then ship').title).toBe('Ask, then ship');
  });
});

describe('+ a board', () => {
  test('by name or key, a name of several words included', () => {
    expect(read('Fix +web').projectId).toBe('b-web');
    expect(read('Fix +MOB').projectId).toBe('b-app');
    expect(read('Fix +mobile app now')).toMatchObject({ projectId: 'b-app', title: 'Fix now' });
  });

  test('a board not in the list given (private and not theirs, or archived) stays text', () => {
    expect(read('Fix +Secret')).toMatchObject({ projectId: null, title: 'Fix +Secret' });
  });

  test('a plus in a sum is a sum', () => {
    expect(read('Check 2 +2 maths').title).toBe('Check 2 +2 maths');
  });
});

describe('# labels', () => {
  test('each existing one, a name of several words included', () => {
    expect(read('Tidy #bug #ux #good first issue')).toMatchObject({
      title: 'Tidy',
      labelIds: ['l-bug', 'l-ux', 'l-first'],
    });
  });

  test('one given twice is taken once', () => {
    expect(read('Tidy #bug #BUG').labelIds).toEqual(['l-bug']);
  });

  test('an unknown label stays text and is never made', () => {
    expect(read('Fix #3 now')).toMatchObject({ title: 'Fix #3 now', labelIds: [] });
    expect(read('Use #hashtag')).toMatchObject({ title: 'Use #hashtag', labelIds: [] });
  });
});

describe('! priority', () => {
  test('urgent, high, medium (or med) and low; anything else is words', () => {
    expect(read('A !urgent').priority).toBe('URGENT');
    expect(read('A !Med').priority).toBe('MEDIUM');
    expect(read('A !important')).toMatchObject({ priority: null, title: 'A !important' });
  });

  test('one chip, for the one that counts', () => {
    const line = read('Bug !low !high');
    expect(line.priority).toBe('HIGH');
    expect(line.pieces.filter((p) => p.kind === 'priority')).toHaveLength(1);
  });
});

describe('a due day in words', () => {
  test('today, tomorrow, a weekday, next week, a span', () => {
    expect(read('Ship it today').dueOn).toBe('2026-12-23');
    expect(read('Ship it tomorrow').dueOn).toBe('2026-12-24');
    expect(read('Ship it friday').dueOn).toBe('2026-12-25');
    expect(read('Ship it wed').dueOn).toBe('2026-12-30');
    expect(read('Ship it next week').dueOn).toBe('2026-12-28');
    expect(read('Ship it in 3 days').dueOn).toBe('2026-12-26');
    expect(read('Ship it in a week').dueOn).toBe('2026-12-30');
  });

  test('a calendar date, rolling into next year once this year’s has gone', () => {
    expect(read('Pay rent dec 30').dueOn).toBe('2026-12-30');
    expect(read('Pay rent 30 dec').dueOn).toBe('2026-12-30');
    expect(read('Pay rent 30th of December').dueOn).toBe('2026-12-30');
    expect(read('Pay rent 30/12').dueOn).toBe('2026-12-30');
    expect(read('Pay rent jan 5').dueOn).toBe('2027-01-05');
    expect(read('Pay rent dec 1').dueOn).toBe('2027-12-01');
    expect(read('Pay rent 2027-03-04').dueOn).toBe('2027-03-04');
  });

  test('day and month in the order the person writes dates', () => {
    const us = { ...ctx, reading: { ...DUE_READING_DEFAULT, dayFirst: false } };
    expect(read('Pay 3/4', us).dueOn).toBe('2027-03-04');
    expect(read('Pay 3/4').dueOn).toBe('2027-04-03');
    // Only one order makes a date: that one, whichever the person writes.
    expect(read('Pay 12/30').dueOn).toBe('2026-12-30');
  });

  test('a time after it is read and set aside, as an issue keeps a day', () => {
    expect(read('Call fri 5pm')).toMatchObject({ title: 'Call', dueOn: '2026-12-25' });
    expect(read('Call tomorrow at 9:30')).toMatchObject({ title: 'Call', dueOn: '2026-12-24' });
    expect(read('Call fri 25:00')).toMatchObject({ title: 'Call fri 25:00', dueOn: null });
  });

  test('the words that lead into it go with it', () => {
    expect(read('Send the deck by fri')).toMatchObject({
      title: 'Send the deck',
      dueOn: '2026-12-25',
    });
    expect(read('Demo due on dec 30')).toMatchObject({ title: 'Demo', dueOn: '2026-12-30' });
  });

  test('only at the end, so a day inside the title stays words', () => {
    expect(read('Release 2.0 friday notes')).toMatchObject({
      title: 'Release 2.0 friday notes',
      dueOn: null,
    });
    expect(read('Release 2.0 friday')).toMatchObject({ title: 'Release 2.0', dueOn: '2026-12-25' });
    expect(read('Monday meeting notes').dueOn).toBeNull();
  });

  test('the last day phrase is the one taken', () => {
    expect(read('Move tomorrow’s standup to fri')).toMatchObject({
      title: 'Move tomorrow’s standup to',
      dueOn: '2026-12-25',
    });
  });

  test('at the end ahead of other pieces counts as the end', () => {
    expect(read('Fix login tomorrow @ana !low')).toMatchObject({
      title: 'Fix login',
      dueOn: '2026-12-24',
    });
  });

  test('numbers, versions and bare times are never a day', () => {
    expect(read('Fix bug 3').dueOn).toBeNull();
    expect(read('Upgrade to 2.0').dueOn).toBeNull();
    expect(read('Standup at 9').dueOn).toBeNull();
    expect(read('Split 50/50').dueOn).toBeNull();
    expect(read('Order 31/02').dueOn).toBeNull();
    expect(read('Ask if we may').dueOn).toBeNull();
  });

  test('in Spanish, for someone reading Robis in Spanish', () => {
    expect(read('Llamar a Ana mañana', spanish)).toMatchObject({
      title: 'Llamar a Ana',
      dueOn: '2026-12-24',
    });
    expect(read('Llamar hoy', spanish).dueOn).toBe('2026-12-23');
    expect(read('Llamar el viernes', spanish)).toMatchObject({
      title: 'Llamar',
      dueOn: '2026-12-25',
    });
    expect(read('Llamar pasado mañana', spanish).dueOn).toBe('2026-12-25');
    expect(read('Pagar 30 de diciembre', spanish).dueOn).toBe('2026-12-30');
    expect(read('Pagar la semana que viene', spanish).dueOn).toBe('2026-12-28');
    expect(read('Pagar en 3 días', spanish).dueOn).toBe('2026-12-26');
    expect(read('Pagar el lunes a las 17:00', spanish).dueOn).toBe('2026-12-28');
  });

  test('Spanish words are not read for someone reading in English', () => {
    expect(read('Ask Dom').dueOn).toBeNull();
    expect(read('Ask Dom', spanish).dueOn).toBe('2026-12-27');
  });
});

describe('escapes and chips put back', () => {
  test('a backslash before a prefix keeps it literal', () => {
    expect(read('Fix \\#3 for \\@ana \\!high')).toMatchObject({
      title: 'Fix #3 for @ana !high',
      assigneeId: null,
      priority: null,
      labelIds: [],
    });
    expect(read('Tag \\#bug').labelIds).toEqual([]);
  });

  test('removing a chip turns its words back into title text', () => {
    const typed = 'Fix login fri @ana +Web #bug !high';
    const pieces = read(typed).pieces;
    const kept = pieces.reduce(keepAsText, NO_DECISIONS);
    expect(readCapture(typed, ctx, kept)).toMatchObject({
      title: typed,
      dueOn: null,
      assigneeId: null,
      projectId: null,
      labelIds: [],
      priority: null,
      pieces: [],
    });
  });

  test('removing one chip leaves the others', () => {
    const typed = 'Meet @ana at the cafe fri';
    const due = pieceOf(typed, 'due');
    expect(readCapture(typed, ctx, keepAsText(NO_DECISIONS, due))).toMatchObject({
      title: 'Meet at the cafe fri',
      assigneeId: 'u-ana',
      dueOn: null,
    });
  });

  test('decisions are new values; the ones given are not changed', () => {
    const due = pieceOf('Call fri', 'due');
    const kept = keepAsText(NO_DECISIONS, due);
    expect(kept).not.toBe(NO_DECISIONS);
    expect(NO_DECISIONS.asText.size).toBe(0);
  });
});

describe('the due day reader on its own', () => {
  test('null for anything that is not plainly a day', () => {
    expect(readDueDay('later', NOW)).toBeNull();
    expect(readDueDay('tonight', NOW)).toBeNull();
    expect(readDueDay('9am', NOW)).toBeNull();
    expect(readDueDay('in 2 hours', NOW)).toBeNull();
    expect(readDueDay('', NOW)).toBeNull();
    expect(readDueDay('on', NOW)).toBeNull();
  });

  test('a week starting on Sunday moves next week to Sunday', () => {
    const sunday = { ...DUE_READING_DEFAULT, weekStart: 0 };
    expect(readDueDay('next week', NOW, sunday)).toBe('2026-12-27');
  });

  test('a weekday on that very day means the next one', () => {
    expect(readDueDay('wednesday', NOW)).toBe('2026-12-30');
  });
});

describe('how a person’s dates are read', () => {
  test('in their language and regional form', () => {
    expect(dueReadingFor('en', 'en-GB')).toMatchObject({ spanish: false, dayFirst: true });
    expect(dueReadingFor('en', 'en-US')).toMatchObject({ spanish: false, dayFirst: false });
    expect(dueReadingFor('es', 'es-ES')).toMatchObject({ spanish: true, dayFirst: true });
  });

  test('a week starts on Monday, or Sunday where the region says so', () => {
    expect(dueReadingFor('en', 'en-GB').weekStart).toBe(1);
    expect(dueReadingFor('en', 'en-US').weekStart).toBe(0);
  });
});
