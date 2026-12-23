import { describe, expect, test } from 'bun:test';
import { announceBroadcast, announceMessage } from '@robis/api/message-post';
import type { Database } from '@robis/database';

const broken = new Proxy(
  {},
  {
    get: () => () => {
      throw new Error('database away');
    },
  },
) as unknown as Database;

/**
 * Telling others of a message already kept: a hiccup there (the realtime
 * event, the mention notices) is logged, never thrown, so the sender is not
 * told it failed and does not send it again, to every room it went to.
 */
describe('announcing a kept message', () => {
  test('a failure to publish or to tell is logged, and the send still succeeds', async () => {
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

  test('sent to several rooms, a failure is logged for each room, and the send still succeeds', async () => {
    const warned: string[] = [];
    const log = { warn: (_details: object, message: string) => warned.push(message) };

    await expect(
      announceBroadcast(
        broken,
        {
          workspaceId: '00000000-0000-4000-8000-000000000001',
          actorId: '00000000-0000-4000-8000-000000000002',
          text: 'Hello @ana',
          rooms: [
            {
              channelId: '00000000-0000-4000-8000-000000000003',
              channelName: 'general',
              messageId: '00000000-0000-4000-8000-000000000004',
            },
            {
              channelId: '00000000-0000-4000-8000-000000000005',
              channelName: 'ops',
              messageId: '00000000-0000-4000-8000-000000000006',
            },
          ],
        },
        log,
      ),
    ).resolves.toBeUndefined();
    expect(warned.filter((message) => message === 'chat message event not sent')).toHaveLength(2);
    expect(warned).toContain('chat mentions not sent');
  });
});
