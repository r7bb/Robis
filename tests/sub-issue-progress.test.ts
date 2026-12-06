import { describe, expect, test } from 'bun:test';
import { subIssueProgress } from '@robis/web/features/board/sub-issue-progress.ts';

describe('a parent issue’s sub-issues, counted on the board', () => {
  test('done of total, per parent; cards with no parent count for nothing', () => {
    const progress = subIssueProgress([
      { parentId: 'p1', status: 'DONE' },
      { parentId: 'p1', status: 'IN_PROGRESS' },
      { parentId: 'p1', status: 'TODO' },
      { parentId: 'p2', status: 'DONE' },
      { parentId: null, status: 'DONE' },
      { status: 'TODO' },
    ]);
    expect(progress.get('p1')).toEqual({ done: 1, total: 3 });
    expect(progress.get('p2')).toEqual({ done: 1, total: 1 });
    expect(progress.size).toBe(2);
  });

  test('a cancelled sub-issue is no longer work to do, so not counted either way', () => {
    const progress = subIssueProgress([
      { parentId: 'p1', status: 'DONE' },
      { parentId: 'p1', status: 'CANCELED' },
    ]);
    expect(progress.get('p1')).toEqual({ done: 1, total: 1 });
    expect(subIssueProgress([{ parentId: 'p3', status: 'CANCELED' }]).has('p3')).toBe(false);
  });
});
