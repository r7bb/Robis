import { describe, expect, test } from 'bun:test';
import { announceMessage } from '@robis/api/message-post';
import type { Database } from '@robis/database';

/**
 * Telling others of a message already kept: a hiccup there (the realtime
 * event, the mention notices) is logged, never thrown, so the sender is not
 * told it failed and does not send it again, to every room it went to.
 */
describe('announcing a kept message', () => {
  test('a failure to publish or to tell is logged, and the send still succeeds', async () => {
    const broken = new Proxy(
      {},
      {
        get: () => () => {
          throw new Error('database away');
        },
      },
    ) as unknown as Database;
    const warned: string[] = [];
    const log = { warn: (_details: object, message: string) => warned.push(message) };

    await expect(
      announceMessage(
        broken,
        {
          workspaceId: '00000000-0000-4000-8000-000000000001',
          actorId: '00000000-0000-4000-8000-000000000002',
          channelId: '00000000-0000-4000-8000-000000000003',
          channelName: 'general',
          messageId: '00000000-0000-4000-8000-000000000004',
          text: 'Hello @ana',
        },
        log,
      ),
    ).resolves.toBeUndefined();
    expect(warned.length).toBeGreaterThanOrEqual(1);
    expect(warned).toContain('chat message event not sent');
  });
});
