import { describe, expect, test } from 'bun:test';
import { type ArisingState, arisingCounts, arisingState, type IssueStatus } from '@robis/shared';
import {
  type ArisingAction,
  actionMark,
} from '@robis/web/features/meetings/agenda/actions-arising-model.ts';

/**
 * Actions from the last meeting: an issue's status reads as open, done or
 * canceled, and the counts take each action as its issue stands, or as
 * its line is ticked when it has none. The agenda marks each the same way.
 */

describe('an issue’s state', () => {
  test.each<[IssueStatus, ArisingState]>([
    ['TODO', 'open'],
    ['IN_PROGRESS', 'open'],
    ['IN_REVIEW', 'open'],
    ['DONE', 'done'],
    ['CANCELED', 'canceled'],
  ])('%s reads as %s', (status, state) => {
    expect(arisingState(status)).toBe(state);
  });
});

describe('the counts', () => {
  test('a follow-up without an issue counts as its line is ticked', () => {
    expect(
      arisingCounts([
        { doneInNotes: false, issue: null },
        { doneInNotes: true, issue: null },
        { doneInNotes: false, issue: null },
      ]),
    ).toEqual({ open: 2, done: 1 });
  });

  test('one with an issue counts as the issue stands, whatever its line says', () => {
    expect(
      arisingCounts([
        { doneInNotes: true, issue: { state: 'open' } },
        { doneInNotes: true, issue: { state: 'done' } },
        { doneInNotes: false, issue: { state: 'done' } },
      ]),
    ).toEqual({ open: 1, done: 2 });
  });

  test('canceled, hidden and missing issues count as neither', () => {
    expect(
      arisingCounts([
        { doneInNotes: true, issue: { state: 'canceled' } },
        { doneInNotes: true, issue: { state: 'hidden' } },
        { doneInNotes: true, issue: { state: 'missing' } },
      ]),
    ).toEqual({ open: 0, done: 0 });
    expect(arisingCounts([])).toEqual({ open: 0, done: 0 });
  });
});

describe('an action’s mark on the agenda', () => {
  const action = (doneInNotes: boolean, issue: ArisingAction['issue']): ArisingAction => ({
    line: 0,
    text: 'Book the hall',
    doneInNotes,
    issue,
  });

  test('a follow-up without an issue is open until its line is ticked', () => {
    expect(actionMark(action(false, null))).toBe('open');
    expect(actionMark(action(true, null))).toBe('done');
  });

  test('one with an issue reads as the issue stands, hidden or gone included', () => {
    const issue = {
      id: '00000000-0000-4000-8000-000000000001',
      key: 'OPS-12',
      title: 'Book the hall',
      assignee: null,
      finishedSince: false,
    };
    expect(actionMark(action(true, { ...issue, state: 'open' }))).toBe('open');
    expect(actionMark(action(true, { ...issue, state: 'canceled' }))).toBe('canceled');
    expect(actionMark(action(true, { state: 'hidden' }))).toBe('hidden');
    expect(actionMark(action(true, { state: 'missing', key: 'OPS-12' }))).toBe('missing');
  });
});
