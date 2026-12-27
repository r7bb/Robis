import { describe, expect, test } from 'bun:test';
import { concernsBoard, staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * `boards.changed`: some private board's readers changed, which one unsaid.
 * Everyone in the workspace hears it, so whoever just lost a board drops it
 * from their lists, and an open board checks whether it is still theirs.
 */

describe('a change to who reads some board', () => {
  const event = { type: 'boards.changed', workspaceId: 'w1', actorId: null } as const;

  test('reads the boards list and the documents again', () => {
    expect(staleKeys(event)).toEqual([
      ['projects', 'w1'],
      ['documents', 'w1'],
    ]);
  });

  test('has every open board check it is still there', () => {
    expect(concernsBoard(event, 'p1')).toBe(true);
    expect(concernsBoard(event, 'p2')).toBe(true);
  });
});
