import { describe, expect, test } from 'bun:test';
import { staleKeys } from '@robis/web/lib/realtime-events.ts';

describe('motions.changed', () => {
  test('reads the meeting’s motions again, and the meetings list, so a card shows check-in opening or closing', () => {
    const keys = staleKeys({
      type: 'motions.changed',
      workspaceId: 'ws-1',
      meetingId: 'm-1',
      actorId: null,
    });
    expect(keys).toEqual([
      ['motions', 'ws-1', 'm-1'],
      ['meetings', 'ws-1'],
    ]);
  });
});
