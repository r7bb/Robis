import { describe, expect, test } from 'bun:test';
import { staleKeys } from '@robis/web/lib/realtime-events.ts';

describe('resolutions.changed', () => {
  test('reads the resolutions again, Your day’s list of those waiting, and the decisions', () => {
    expect(staleKeys({ type: 'resolutions.changed', workspaceId: 'ws-1', actorId: null })).toEqual([
      ['resolutions', 'ws-1'],
      ['my-resolutions'],
      ['decisions', 'ws-1'],
    ]);
  });
});
