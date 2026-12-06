import { describe, expect, test } from 'bun:test';
import { historyLine } from '@robis/web/features/issues/history-lines.ts';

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
      'moved it from Todo to In Progress',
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
    ).toBe('moved it from In Review to Done');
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
