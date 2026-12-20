import { describe, expect, test } from 'bun:test';
import { watchedIn } from '@robis/web/lib/watched-boards.ts';

/** The sidebar marks the boards you watch in the workspace it shows. */

describe('the boards marked as watched', () => {
  const boards = [
    { workspaceId: 'w1', projectId: 'p1' },
    { workspaceId: 'w2', projectId: 'p2' },
    { workspaceId: 'w1', projectId: 'p3' },
  ];

  test('are those you watch in this workspace only', () => {
    expect([...watchedIn(boards, 'w1')]).toEqual(['p1', 'p3']);
    expect([...watchedIn(boards, 'w2')]).toEqual(['p2']);
  });

  test('are none while the list is loading, or in a workspace you watch nothing in', () => {
    expect(watchedIn(undefined, 'w1').size).toBe(0);
    expect(watchedIn(boards, 'w3').size).toBe(0);
  });
});
