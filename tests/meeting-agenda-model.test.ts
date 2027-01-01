import { describe, expect, test } from 'bun:test';
import { agendaTimes } from '@robis/shared';
import {
  blankDraft,
  type DraftItem,
  draftFrom,
  draftProblem,
  draftsFromPrevious,
  draftsToBody,
  minutesValue,
  paperNumber,
} from '@robis/web/features/meetings/agenda/agenda-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { translatePlural } from '@robis/web/lib/i18n/translate.ts';

/**
 * A meeting's agenda without a database: when each item starts, what the
 * editor's items send, what stops them saving, and how an item points at
 * the meeting's papers.
 */

const START = '2030-01-14T10:00:00.000Z';
const at = (minutes: number) => new Date(Date.parse(START) + minutes * 60_000).toISOString();

describe('agendaTimes', () => {
  test('starts each item when the ones before it end', () => {
    expect(agendaTimes(START, [{ minutes: 5 }, { minutes: 20 }, { minutes: 30 }], 60)).toEqual({
      starts: [at(0), at(5), at(25)],
      totalMinutes: 55,
      over: false,
    });
  });

  test('an item without minutes moves the clock on by nothing', () => {
    const timing = agendaTimes(
      new Date(START),
      [{ minutes: null }, { minutes: 10 }, { minutes: null }, { minutes: 5 }],
      60,
    );
    expect(timing.starts).toEqual([at(0), at(0), at(10), at(10)]);
    expect(timing.totalMinutes).toBe(15);
  });

  test('says when the items run over the meeting, and not when they fill it exactly', () => {
    expect(agendaTimes(START, [{ minutes: 45 }, { minutes: 30 }], 60)).toMatchObject({
      totalMinutes: 75,
      over: true,
    });
    expect(agendaTimes(START, [{ minutes: 60 }], 60).over).toBe(false);
  });

  test('an empty agenda starts nothing and takes no time', () => {
    expect(agendaTimes(START, [], 30)).toEqual({ starts: [], totalMinutes: 0, over: false });
  });
});

const draft = (fields: Partial<DraftItem>): DraftItem => ({ ...blankDraft('k'), ...fields });

describe('the editor’s items', () => {
  test.each([
    ['', null],
    ['  ', null],
    ['15', 15],
    ['240', 240],
    ['0', 'invalid'],
    ['241', 'invalid'],
    ['1.5', 'invalid'],
    ['ten', 'invalid'],
  ] as const)('minutes typed as %p read as %p', (typed, value) => {
    expect(minutesValue(typed)).toBe(value);
  });

  test('the first item without a title, or with minutes out of range, stops the save', () => {
    expect(draftProblem([draft({ title: 'One' }), draft({ title: ' ' })])).toEqual({
      kind: 'title',
      number: 2,
    });
    expect(draftProblem([draft({ title: 'One', minutes: '300' })])).toEqual({
      kind: 'minutes',
      number: 1,
    });
    expect(draftProblem([draft({ title: 'One', minutes: '10' })])).toBeNull();
  });

  test('send trimmed fields, an id only for an item already on the agenda, and none for empty ones', () => {
    const kept = draftFrom({
      id: 'item-1',
      position: 0,
      title: 'Accounts',
      purpose: 'decision',
      minutes: 20,
      presenter: { id: 'ana', name: 'Ana' },
      document: null,
      notes: null,
      closed: false,
      startsAt: START,
      startedAt: null,
      endedAt: null,
      consent: true,
      pulled: null,
      paperDue: null,
      ownPaper: false,
    });
    expect(kept).toMatchObject({ key: 'item-1', minutes: '20', notes: '' });
    const fresh = draft({
      title: '  New  ',
      notes: ' Bring the figures ',
      document: { id: 'd', title: 'D' },
    });
    expect(draftsToBody([kept, fresh])).toEqual([
      {
        id: 'item-1',
        title: 'Accounts',
        purpose: 'decision',
        minutes: 20,
        presenterId: 'ana',
        documentId: null,
        notes: null,
        consent: true,
        closed: false,
      },
      {
        title: 'New',
        purpose: 'discussion',
        minutes: null,
        presenterId: null,
        documentId: 'd',
        notes: 'Bring the figures',
        consent: false,
        closed: false,
      },
    ]);
  });

  test('copied from the meeting before, items are new ones without a document', () => {
    const copied = draftsFromPrevious(
      [
        {
          title: 'Budget',
          purpose: 'decision',
          minutes: 20,
          presenter: { id: 'u1', name: 'Ana' },
          notes: 'Bring the figures.',
          consent: true,
          closed: false,
        },
        {
          title: 'Any other business',
          purpose: 'discussion',
          minutes: null,
          presenter: null,
          notes: null,
          consent: false,
          closed: true,
        },
      ],
      7,
    );
    expect(copied).toEqual([
      {
        key: 'copied-7',
        id: null,
        title: 'Budget',
        purpose: 'decision',
        minutes: '20',
        presenter: { id: 'u1', name: 'Ana' },
        document: null,
        notes: 'Bring the figures.',
        consent: true,
        closed: false,
      },
      {
        key: 'copied-8',
        id: null,
        title: 'Any other business',
        purpose: 'discussion',
        minutes: '',
        presenter: null,
        document: null,
        notes: '',
        consent: false,
        closed: true,
      },
    ]);
    // Saved, they go as new items: no ids, no documents.
    expect(draftsToBody(copied).map((item) => [item.id, item.documentId])).toEqual([
      [undefined, null],
      [undefined, null],
    ]);
  });

  test('an item’s document is the paper it matches, numbered from 1', () => {
    expect(paperNumber('b', ['a', 'b', 'c'])).toBe(2);
    expect(paperNumber('z', ['a', 'b'])).toBeNull();
  });
});

describe('the words', () => {
  test('count minutes in the singular and the plural', () => {
    expect(translatePlural('en', 'meetingAgenda.minutes', 1)).toBe('1 minute');
    expect(translatePlural('en', 'meetingAgenda.minutes', 20)).toBe('20 minutes');
    expect(translatePlural('es', 'meetingAgenda.minutes', 1)).toBe('1 minuto');
  });

  test('the trail says the agenda was set and for which meeting', () => {
    expect(describeEvent('meeting.agenda_set', { title: 'AGM', count: 3 })).toBe(
      'set the agenda for AGM',
    );
    expect(describeEvent('meeting.agenda_set', {})).toBe('set the agenda for');
  });
});
