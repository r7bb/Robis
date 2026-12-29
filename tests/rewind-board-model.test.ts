import { describe, expect, test } from 'bun:test';
import {
  changeStops,
  compareWithNow,
  fractionOf,
  knownGroups,
  momentAt,
  parseRewindAt,
  REWIND_PARAM,
  rewindParam,
  stepFrom,
  tickLayout,
  withRewindAt,
} from '@robis/web/features/rewind/rewind-model.ts';
import { brokenLine, knownLine, momentLine } from '@robis/web/features/rewind/rewind-words.ts';
import { setFormatLocale } from '@robis/web/lib/i18n/format.ts';
import type { MessageKey } from '@robis/web/lib/i18n/messages/en.ts';
import { translate, type Vars } from '@robis/web/lib/i18n/translate.ts';

const at = (iso: string) => Date.parse(iso);

describe('the moment in the address', () => {
  test('reads a full ISO moment, with Z or an offset, seconds optional', () => {
    expect(parseRewindAt('2026-12-15T16:12:00Z')?.toISOString()).toBe('2026-12-15T16:12:00.000Z');
    expect(parseRewindAt('2026-12-15T17:12+01:00')?.toISOString()).toBe('2026-12-15T16:12:00.000Z');
    expect(parseRewindAt('2026-12-15T16:12:00.250Z')?.toISOString()).toBe(
      '2026-12-15T16:12:00.250Z',
    );
  });

  test('anything else is no moment, so the board opens as it is now', () => {
    for (const value of [null, undefined, '', 'yesterday', '2026-12-15', '2026-12-15T16:12:00']) {
      expect(parseRewindAt(value)).toBeNull();
    }
    expect(parseRewindAt('2026-13-45T99:99:00Z')).toBeNull();
  });

  test('is written to the second, as the example link has it', () => {
    expect(rewindParam(new Date('2026-12-15T16:12:00.987Z'))).toBe('2026-12-15T16:12:00Z');
  });

  test('is set and taken out with the rest of the query kept', () => {
    const set = withRewindAt('view=table&q=x', new Date('2026-12-15T16:12:00Z'));
    const params = new URLSearchParams(set);
    expect(params.get(REWIND_PARAM)).toBe('2026-12-15T16:12:00Z');
    expect(params.get('view')).toBe('table');
    expect(withRewindAt(set, null)).toBe('view=table&q=x');
  });

  test('round-trips: what is written reads back as the same second', () => {
    const moment = new Date('2026-01-04T09:30:15Z');
    expect(parseRewindAt(rewindParam(moment))?.getTime()).toBe(moment.getTime());
  });
});

describe('the track', () => {
  const span = { from: at('2026-12-01T00:00:00Z'), to: at('2026-12-11T00:00:00Z') };

  test('places a moment along it, held to its ends', () => {
    expect(fractionOf(at('2026-12-06T00:00:00Z'), span)).toBe(0.5);
    expect(fractionOf(at('2026-11-01T00:00:00Z'), span)).toBe(0);
    expect(fractionOf(at('2027-01-01T00:00:00Z'), span)).toBe(1);
    expect(fractionOf(5, { from: 10, to: 10 })).toBe(1);
  });

  test('turns a place back into a moment, to the second', () => {
    expect(new Date(momentAt(0.5, span)).toISOString()).toBe('2026-12-06T00:00:00.000Z');
    expect(momentAt(-1, span)).toBe(span.from);
    expect(momentAt(2, span)).toBe(span.to);
  });

  test('has a tick at the middle of each day with changes, the busiest the tallest', () => {
    const ticks = tickLayout(
      [
        { day: '2026-12-02', count: 1 },
        { day: '2026-12-05', count: 0 },
        { day: '2026-12-08', count: 40 },
      ],
      span,
    );
    expect(ticks.map((t) => t.day)).toEqual(['2026-12-02', '2026-12-08']);
    expect(ticks[0]?.left).toBeCloseTo(0.15, 5);
    expect(ticks[1]?.left).toBeCloseTo(0.75, 5);
    expect(ticks[1]?.weight).toBe(1);
    // A day of one change is still seen beside a day of forty.
    expect(ticks[0]?.weight).toBeGreaterThanOrEqual(1 / 3);
    expect(ticks[0]?.weight).toBeLessThan(1);
  });

  test('has no ticks for a board with no changes', () => {
    expect(tickLayout([], span)).toEqual([]);
  });
});

describe('previous and next change', () => {
  const span = { from: at('2026-12-01T10:00:00Z'), to: at('2026-12-09T12:00:00Z') };
  const days = [
    { day: '2026-12-01', count: 3 },
    { day: '2026-12-04', count: 2 },
    { day: '2026-12-09', count: 5 },
  ];

  test('stops at the start, the close of each day with changes, and now', () => {
    expect(changeStops(days, span).map((s) => new Date(s).toISOString())).toEqual([
      '2026-12-01T10:00:00.000Z',
      '2026-12-01T23:59:59.000Z',
      '2026-12-04T23:59:59.000Z',
      '2026-12-09T12:00:00.000Z',
    ]);
  });

  test('steps back and forth from anywhere, and stops at the ends', () => {
    const stops = changeStops(days, span);
    const now = span.to;
    const back = stepFrom(stops, now, -1);
    expect(new Date(back ?? 0).toISOString()).toBe('2026-12-04T23:59:59.000Z');
    const between = at('2026-12-03T00:00:00Z');
    expect(new Date(stepFrom(stops, between, 1) ?? 0).toISOString()).toBe(
      '2026-12-04T23:59:59.000Z',
    );
    expect(new Date(stepFrom(stops, between, -1) ?? 0).toISOString()).toBe(
      '2026-12-01T23:59:59.000Z',
    );
    expect(stepFrom(stops, span.from, -1)).toBeNull();
    expect(stepFrom(stops, now, 1)).toBeNull();
  });

  test('a moment within a second of a stop counts as on it', () => {
    const stops = changeStops(days, span);
    const onStop = at('2026-12-04T23:59:59.400Z');
    expect(new Date(stepFrom(stops, onStop, 1) ?? 0).toISOString()).toBe(
      '2026-12-09T12:00:00.000Z',
    );
  });

  test('a board made today steps between its start and now', () => {
    const today = { from: at('2026-12-09T08:00:00Z'), to: at('2026-12-09T08:05:00Z') };
    expect(changeStops([{ day: '2026-12-09', count: 4 }], today)).toEqual([today.from, today.to]);
  });
});

describe('compare with now', () => {
  const columnOf = (card: { status: string; stateId?: string | null }) =>
    card.stateId ?? card.status;

  test('marks cards gone and moved since, and lists those added since', () => {
    const past = [
      { id: 'a', status: 'TODO' as const },
      { id: 'b', status: 'TODO' as const },
      { id: 'c', status: 'IN_PROGRESS' as const },
    ];
    const now = [
      { id: 'a', status: 'TODO' as const },
      { id: 'c', status: 'DONE' as const },
      { id: 'd', status: 'IN_REVIEW' as const },
      { id: 'e', status: 'IN_REVIEW' as const, pending: true },
    ];
    const { marks, added } = compareWithNow(past, now, columnOf);
    expect(marks.get('a')).toBeUndefined();
    expect(marks.get('b')).toEqual({ kind: 'removed' });
    expect(marks.get('c')).toEqual({ kind: 'moved', to: 'DONE' });
    // Not yet sent from this device: not counted as added.
    expect(added.map((card) => card.id)).toEqual(['d']);
  });

  test('a move between two of the board’s own statuses counts', () => {
    const { marks } = compareWithNow(
      [{ id: 'a', status: 'IN_PROGRESS', stateId: 'review' }],
      [{ id: 'a', status: 'IN_PROGRESS', stateId: 'qa' }],
      columnOf,
    );
    expect(marks.get('a')).toEqual({ kind: 'moved', to: 'qa' });
  });

  test('a card whose column the record does not know is never called moved', () => {
    const { marks } = compareWithNow([{ id: 'a' }], [{ id: 'a', status: 'DONE' }], columnOf);
    expect(marks.size).toBe(0);
  });
});

describe('what the record knows', () => {
  const dayOf = (iso: string) => iso.slice(0, 10);

  test('columns and titles from the beginning, the rest by the day first recorded', () => {
    const start = '2025-11-01T09:00:00.000Z';
    const { groups, unknown } = knownGroups(
      {
        title: start,
        status: start,
        assigneeId: '2026-01-04T10:00:00.000Z',
        priority: '2026-01-04T15:00:00.000Z',
        labels: '2026-01-06T10:00:00.000Z',
      },
      dayOf,
    );
    expect(groups).toEqual([
      { fields: ['status', 'title'], from: null },
      { fields: ['assigneeId', 'priority'], from: '2026-01-04T10:00:00.000Z' },
      { fields: ['labels'], from: '2026-01-06T10:00:00.000Z' },
    ]);
    expect(unknown).toEqual(['dueOn']);
  });

  test('a field first recorded at the board’s first event is from the beginning too', () => {
    const start = '2026-12-01T09:00:00.000Z';
    const { groups } = knownGroups({ title: start, status: start, priority: start }, dayOf);
    expect(groups).toEqual([{ fields: ['status', 'title', 'priority'], from: null }]);
  });

  test('before the board’s first event nothing is known', () => {
    const { groups, unknown } = knownGroups({}, dayOf);
    expect(groups).toEqual([]);
    expect(unknown).toHaveLength(6);
  });
});

describe('the sentences', () => {
  const en = (key: MessageKey, vars?: Vars) => translate('en', key, vars);
  const es = (key: MessageKey, vars?: Vars) => translate('es', key, vars);
  const now = new Date('2026-12-29T12:00:00');
  const start = '2026-11-01T09:00:00';

  test('say plainly what is known, and from when', () => {
    setFormatLocale('en', ['en-GB']);
    const knownFrom = {
      title: start,
      status: start,
      assigneeId: '2026-12-04T10:00:00',
      priority: '2026-12-04T15:00:00',
    };
    expect(knownLine(knownFrom, en, now)).toBe(
      'Columns and titles from the beginning; owners and priorities from 4 Dec; labels and due days not recorded then.',
    );
    setFormatLocale('es', ['es-ES']);
    expect(knownLine(knownFrom, es, now)).toBe(
      'Columnas y títulos desde el principio; responsables y prioridades desde el 4 dic; etiquetas y fechas de entrega sin registrar entonces.',
    );
  });

  test('say nothing of what is known before anything was', () => {
    expect(knownLine({}, en, now)).toBe('');
  });

  test('a moment said in the reader’s language, with the year only when it is another', () => {
    setFormatLocale('en', ['en-US']);
    expect(momentLine(new Date('2026-12-15T16:12:00'), now)).toBe('Tue, Dec 15, 4:12 PM');
    expect(momentLine(new Date('2025-12-15T16:12:00'), now)).toContain('2025');
    setFormatLocale('en', ['en-GB']);
    expect(momentLine(new Date('2026-12-15T16:12:00'), now)).toBe('Tue 15 Dec, 16:12');
  });

  test('a failed check names the event in plain words', () => {
    expect(brokenLine({ seq: 42, reason: 'altered' }, en)).toBe(
      'Event 42 was changed after it was written.',
    );
    expect(brokenLine({ seq: 7, reason: 'missing' }, es)).toBe('Falta el evento 7 en el registro.');
    expect(brokenLine({ seq: 9, reason: 'something new' }, en)).toBe('Event 9 did not check.');
  });

  test('a break whose event is not shown to the reader is said with no number', () => {
    expect(brokenLine({ seq: null, reason: 'altered' }, en)).toBe(
      'An event was changed after it was written.',
    );
    expect(brokenLine({ seq: null, reason: 'something new' }, es)).toBe(
      'Un evento del registro no cuadró.',
    );
    for (const reason of [
      'missing',
      'altered',
      'relinked',
      'unverifiable',
      'downgraded',
      'unsigned',
      'truncated',
      'x',
    ]) {
      expect(brokenLine({ seq: null, reason }, en)).not.toMatch(/\d|null|#/);
    }
  });
});
