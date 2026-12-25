import { describe, expect, test } from 'bun:test';
import {
  foldHistory,
  foldLine,
  foldSpan,
  historyLine,
} from '@robis/web/features/issues/history-lines.ts';

const event = (eventType: string, extra: Record<string, unknown> = {}) => ({
  eventType,
  from: null,
  to: null,
  fields: [],
  ...extra,
});

describe('a line of an issue’s history', () => {
  test('created, and moved from one column to another', () => {
    expect(historyLine(event('issue.created'))).toBe('created the issue');
    expect(historyLine(event('issue.status_changed', { from: 'TODO', to: 'IN_PROGRESS' }))).toBe(
      'moved it from To do to In progress',
    );
  });

  test('the fields changed, in words people use, joined as a sentence', () => {
    expect(historyLine(event('issue.updated', { fields: ['priority'] }))).toBe(
      'changed the priority',
    );
    expect(historyLine(event('issue.updated', { fields: ['assigneeId', 'dueOn'] }))).toBe(
      'changed the assignee and the due date',
    );
    expect(
      historyLine(event('issue.updated', { fields: ['title', 'estimateMinutes', 'cycleId'] })),
    ).toBe('changed the title, the estimate and the cycle');
  });

  test('a status move that also changed other fields says both', () => {
    expect(
      historyLine(
        event('issue.status_changed', {
          from: 'IN_REVIEW',
          to: 'DONE',
          fields: ['status', 'position'],
        }),
      ),
    ).toBe('moved it from In review to Done');
  });

  test('the board order alone is not news, and an unknown field reads plainly', () => {
    expect(historyLine(event('issue.updated', { fields: ['position'] }))).toBe(
      'moved it on the board',
    );
    expect(historyLine(event('issue.updated', { fields: ['somethingNew'] }))).toBe(
      'edited the issue',
    );
  });

  test('comments on it', () => {
    expect(historyLine(event('comment.created'))).toBe('commented');
    expect(historyLine(event('comment.edited'))).toBe('edited a comment');
    expect(historyLine(event('comment.deleted'))).toBe('deleted a comment');
  });
});

const at = (minute: number) => new Date(Date.UTC(2026, 11, 24, 9, minute)).toISOString();
const change = (
  seq: number,
  minute: number,
  eventType: string,
  extra: Record<string, unknown> = {},
) => ({
  seq,
  at: at(minute),
  actorName: 'Ada',
  actorKind: 'human' as const,
  ...event(eventType, extra),
});

describe('a burst of changes in an issue’s history', () => {
  test('edits one person made close together read as one line naming every field', () => {
    const folds = foldHistory([
      change(3, 4, 'issue.updated', { fields: ['priority'] }),
      change(2, 2, 'issue.updated', { fields: ['description'] }),
      change(1, 0, 'issue.updated', { fields: ['title', 'description'] }),
    ]);
    expect(folds).toHaveLength(1);
    expect(folds[0]?.count).toBe(3);
    expect(folds[0]?.newest.seq).toBe(3);
    expect(folds[0]?.oldest.seq).toBe(1);
    expect(foldLine(folds[0]!)).toBe(
      'changed the title, the description and the priority in 3 edits',
    );
  });

  test('moves close together go from the first column to the last', () => {
    const [fold] = foldHistory([
      change(2, 3, 'issue.status_changed', { from: 'IN_PROGRESS', to: 'DONE' }),
      change(1, 1, 'issue.status_changed', { from: 'TODO', to: 'IN_PROGRESS' }),
    ]);
    expect(foldLine(fold!)).toBe('moved it from To do to Done in 2 moves');
  });

  test('moves that end where they began say so', () => {
    const [fold] = foldHistory([
      change(2, 1, 'issue.status_changed', { from: 'IN_PROGRESS', to: 'TODO' }),
      change(1, 0, 'issue.status_changed', { from: 'TODO', to: 'IN_PROGRESS' }),
    ]);
    expect(foldLine(fold!)).toBe('moved it 2 times and left it in To do');
  });

  test('another person, a gap of more than ten minutes, or another kind of change starts a new line', () => {
    const folds = foldHistory([
      change(5, 40, 'issue.updated', { fields: ['title'] }),
      { ...change(4, 39, 'issue.updated', { fields: ['title'] }), actorName: 'Ben' },
      change(3, 38, 'issue.updated', { fields: ['title'] }),
      change(2, 20, 'issue.updated', { fields: ['title'] }),
      change(1, 19, 'issue.status_changed', { from: 'TODO', to: 'DONE' }),
    ]);
    expect(folds.map((fold) => fold.count)).toEqual([1, 1, 1, 1, 1]);
  });

  test('an automation and a person of the same name are told apart', () => {
    const folds = foldHistory([
      { ...change(2, 1, 'issue.updated', { fields: ['priority'] }), actorKind: 'rule' as const },
      change(1, 0, 'issue.updated', { fields: ['priority'] }),
    ]);
    expect(folds).toHaveLength(2);
  });

  test('comments stay one to a line, and a lone change reads as before', () => {
    const folds = foldHistory([
      change(3, 2, 'comment.created'),
      change(2, 1, 'comment.created'),
      change(1, 0, 'issue.updated', { fields: ['dueOn'] }),
    ]);
    expect(folds.map((fold) => fold.count)).toEqual([1, 1, 1]);
    expect(foldLine(folds[2]!)).toBe('changed the due date');
  });
});

describe('when a folded line happened', () => {
  const minute = (at: Date | string) => new Date(at).toISOString().slice(11, 16);

  test('a burst within one minute gives that minute once', () => {
    const [fold] = foldHistory([
      { ...change(2, 4, 'issue.updated', { fields: ['title'] }), at: '2026-12-24T09:04:40.000Z' },
      change(1, 4, 'issue.updated', { fields: ['priority'] }),
    ]);
    expect(foldSpan(fold!, minute)).toBe('09:04');
  });

  test('a longer burst gives where it began and ended', () => {
    const [fold] = foldHistory([
      change(2, 9, 'issue.updated', { fields: ['title'] }),
      change(1, 2, 'issue.updated', { fields: ['priority'] }),
    ]);
    expect(foldSpan(fold!, minute)).toBe('09:02 to 09:09');
  });
});
