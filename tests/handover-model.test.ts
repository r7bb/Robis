import { describe, expect, test } from 'bun:test';
import type { Holdings } from '@robis/shared';
import {
  choose,
  chooseAll,
  handoverBody,
  handoverKeyFor,
  handoverOwed,
  handsAnythingOn,
  heldCount,
  joinedRecently,
  KEEP,
  NO_CHOICES,
  NOBODY,
  teammatesOf,
} from '@robis/web/features/handover/handover-model.ts';

/**
 * Handing on what someone holds, the pure parts: who may take it, what each
 * choice sends (nothing for a piece left as it is), that leaving with
 * nothing chosen sends nothing, and who Home offers the catch-up to.
 */

const holdings: Holdings = {
  issues: [
    { id: 'i1', key: 'WEB-1', title: 'One', status: 'TODO', boardName: 'Web' },
    { id: 'i2', key: 'WEB-2', title: 'Two', status: 'IN_PROGRESS', boardName: 'Web' },
  ],
  decisions: [
    { id: 'd1', key: 'DEC-1', title: 'Fridays', status: 'decided', revisitOn: '2027-01-30' },
  ],
  meetings: [{ id: 'm1', title: 'Planning', nextStartsAt: '2026-12-30T10:00:00.000Z' }],
  mayWriteNote: true,
};

describe('who may take it', () => {
  test('the people here other than the one leaving, by name; never an agent', () => {
    const members = [
      { userId: 'leo', name: 'Leo', kind: 'human' },
      { userId: 'zoe', name: 'Zoe', kind: 'human' },
      { userId: 'bot', name: 'Bot', kind: 'agent' },
      { userId: 'ana', name: 'Ana', kind: 'human' },
    ];
    expect(teammatesOf(members, 'leo')).toEqual([
      { userId: 'ana', name: 'Ana' },
      { userId: 'zoe', name: 'Zoe' },
    ]);
  });
});

describe('what a handover sends', () => {
  test('nothing chosen sends nothing, and leaving goes straight ahead', () => {
    const body = handoverBody(NO_CHOICES, '   ');
    expect(body).toEqual({ issues: [], decisions: [], meetings: [] });
    expect(handsAnythingOn(body)).toBe(false);
  });

  test('a piece kept as it is is left out; nobody is null; a teammate is their id', () => {
    let choices = choose(NO_CHOICES, 'issues', 'i1', 'ana');
    choices = choose(choices, 'issues', 'i2', KEEP);
    choices = choose(choices, 'decisions', 'd1', NOBODY);
    const body = handoverBody(choices, '');
    expect(body).toEqual({
      issues: [{ id: 'i1', to: 'ana' }],
      decisions: [{ id: 'd1', to: null }],
      meetings: [],
    });
    expect(handsAnythingOn(body)).toBe(true);
  });

  test('a note alone is something to send, trimmed', () => {
    const body = handoverBody(NO_CHOICES, '  The keys are in Docs.  ');
    expect(body.note).toBe('The keys are in Docs.');
    expect(handsAnythingOn(body)).toBe(true);
  });

  test('give everything to one teammate, then change one piece', () => {
    const all = chooseAll(holdings, 'ana');
    const changed = choose(all, 'meetings', 'm1', 'zoe');
    expect(handoverBody(changed, '')).toEqual({
      issues: [
        { id: 'i1', to: 'ana' },
        { id: 'i2', to: 'ana' },
      ],
      decisions: [{ id: 'd1', to: 'ana' }],
      meetings: [{ id: 'm1', to: 'zoe' }],
    });
    // The choices it started from are left as they were.
    expect(all.meetings.m1).toBe('ana');
  });

  test('counts every piece held', () => {
    expect(heldCount(holdings)).toBe(4);
  });
});

describe('who Home offers the catch-up to', () => {
  const now = new Date('2026-12-27T12:00:00Z');
  test('someone who joined in the last two weeks', () => {
    expect(joinedRecently('2026-12-20T12:00:00Z', now)).toBe(true);
    expect(joinedRecently('2026-12-13T12:00:01Z', now)).toBe(true);
  });
  test('not after two weeks, nor with no date, nor dated ahead', () => {
    expect(joinedRecently('2026-12-13T12:00:00Z', now)).toBe(false);
    expect(joinedRecently(undefined, now)).toBe(false);
    expect(joinedRecently('2026-12-28T12:00:00Z', now)).toBe(false);
  });
});

describe('a retry after the handover went through', () => {
  const body = handoverBody(choose(NO_CHOICES, 'issues', 'i1', 'ana'), 'Over to Ana');

  test('the handover is owed only until it has gone through once', () => {
    expect(handoverOwed(body, false)).toBe(true);
    expect(handoverOwed(body, true)).toBe(false);
  });

  test('nothing chosen and no note owes no handover', () => {
    expect(handoverOwed(handoverBody(NO_CHOICES, '  '), false)).toBe(false);
  });

  test('the same choices keep one key, so the server answers a retry from the first', () => {
    let made = 0;
    const make = () => `key-${++made}`;
    const first = handoverKeyFor(null, body, make);
    const again = handoverKeyFor(
      first,
      handoverBody(choose(NO_CHOICES, 'issues', 'i1', 'ana'), ' Over to Ana '),
      make,
    );
    expect(again.key).toBe(first.key);
    expect(made).toBe(1);
  });

  test('changed choices are a new request with a new key', () => {
    let made = 0;
    const make = () => `key-${++made}`;
    const first = handoverKeyFor(null, body, make);
    const changed = handoverKeyFor(
      first,
      handoverBody(choose(NO_CHOICES, 'issues', 'i1', NOBODY), 'Over to Ana'),
      make,
    );
    expect(changed.key).not.toBe(first.key);
  });
});
