import { describe, expect, test } from 'bun:test';
import { staleKeys } from '@robis/web/lib/realtime-events.ts';

describe('time_polls.changed', () => {
  test('reads the polls again, and nothing else, so an answer shows at once', () => {
    expect(staleKeys({ type: 'time_polls.changed', workspaceId: 'ws-1', actorId: null })).toEqual([
      ['meetings', 'ws-1', 'time-polls'],
    ]);
  });
});
