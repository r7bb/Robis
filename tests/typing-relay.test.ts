import { describe, expect, test } from 'bun:test';
import {
  TYPING_ANY_MS,
  TYPING_CHANNELS_KEPT,
  TYPING_EVERY_MS,
  type TypingSocket,
  typingRelay,
} from '@robis/realtime/typing';

/**
 * "Sam is typing…": passed to the others in the workspace who may read its
 * channels, never stored, never to guests, never back to the typist, and
 * at most once every couple of seconds per person and channel.
 */

const CHANNEL = '3f6b0e4c-1a2b-4c3d-8e9f-0a1b2c3d4e5f';

function socket(
  userId: string,
  workspaceId: string | null,
  readsChannels = true,
): TypingSocket & { got: unknown[] } {
  const got: unknown[] = [];
  return {
    data: { connectionId: `c-${userId}`, userId, name: userId, workspaceId, readsChannels },
    send: (message: string) => got.push(JSON.parse(message)),
    got,
  };
}

function setUp(now: { t: number }) {
  const sam = socket('sam', 'w1');
  const alex = socket('alex', 'w1');
  const guest = socket('guest', 'w1', false);
  const elsewhere = socket('zoe', 'w2');
  const published: unknown[] = [];
  const relay = typingRelay({
    instanceId: 'here',
    sockets: () => [sam, alex, guest, elsewhere],
    publish: async (message) => {
      published.push(message);
    },
    now: () => now.t,
  });
  return { sam, alex, guest, elsewhere, published, relay };
}

describe('typing', () => {
  test('passed to the workspace’s readers and the other instances, not the typist or guests', async () => {
    const now = { t: 1000 };
    const { sam, alex, guest, elsewhere, published, relay } = setUp(now);
    await relay.heardFrom(sam, CHANNEL);
    expect(alex.got).toEqual([
      { type: 'typing', workspaceId: 'w1', channelId: CHANNEL, userId: 'sam', name: 'sam' },
    ]);
    expect(sam.got).toEqual([]);
    expect(guest.got).toEqual([]);
    expect(elsewhere.got).toEqual([]);
    expect(published).toHaveLength(1);
  });

  test('at most once every couple of seconds per person and channel', async () => {
    const now = { t: 1000 };
    const { sam, alex, relay } = setUp(now);
    await relay.heardFrom(sam, CHANNEL);
    now.t += 500;
    await relay.heardFrom(sam, CHANNEL);
    expect(alex.got).toHaveLength(1);
    now.t += TYPING_EVERY_MS;
    await relay.heardFrom(sam, CHANNEL);
    expect(alex.got).toHaveLength(2);
  });

  test('not from a guest, a socket not in a workspace, or for a channel id that is not one', async () => {
    const now = { t: 1000 };
    const { alex, guest, published, relay } = setUp(now);
    await relay.heardFrom(guest, CHANNEL);
    await relay.heardFrom(socket('lost', null), CHANNEL);
    await relay.heardFrom(socket('odd', 'w1'), 'not-a-channel');
    expect(alex.got).toEqual([]);
    expect(published).toEqual([]);
  });

  test('a peer’s typing reaches this instance’s readers; our own gossip is ignored', () => {
    const now = { t: 1000 };
    const { alex, relay } = setUp(now);
    const gossip = {
      kind: 'typing' as const,
      workspaceId: 'w1',
      channelId: CHANNEL,
      userId: 'kim',
      name: 'Kim',
    };
    relay.fromPeer({ ...gossip, instanceId: 'here' });
    expect(alex.got).toEqual([]);
    relay.fromPeer({ ...gossip, instanceId: 'there' });
    expect(alex.got).toHaveLength(1);
  });
});

describe('a connection that sends too much', () => {
  test('is passed on at most every half second, and remembered for a few channels at most', async () => {
    const now = { t: 1000 };
    const { sam, alex, relay } = setUp(now);
    const channel = (n: number) => `3f6b0e4c-1a2b-4c3d-8e9f-${String(n).padStart(12, '0')}`;
    // Many made-up channels at once: one passed on, the rest held back.
    for (let n = 0; n < 10; n++) await relay.heardFrom(sam, channel(n));
    expect(alex.got).toHaveLength(1);
    for (let n = 0; n < TYPING_CHANNELS_KEPT + 15; n++) {
      now.t += TYPING_ANY_MS;
      await relay.heardFrom(sam, channel(100 + n));
    }
    expect(relay.remembered(sam.data.connectionId)).toBe(TYPING_CHANNELS_KEPT);
    relay.forget(sam.data.connectionId);
    expect(relay.remembered(sam.data.connectionId)).toBe(0);
  });
});

describe('the typing line', () => {
  test('one, two, or several people, and nothing for nobody', async () => {
    const { typingLine } = await import('@robis/web/features/chat/typing-line.ts');
    expect(typingLine([])).toBeNull();
    expect(typingLine(['Sam'])).toBe('Sam is typing…');
    expect(typingLine(['Sam', 'Alex'])).toBe('Sam and Alex are typing…');
    expect(typingLine(['Sam', 'Alex', 'Kim'])).toBe('Several people are typing…');
  });

  test('the same line in Spanish', async () => {
    const { typingLine } = await import('@robis/web/features/chat/typing-line.ts');
    expect(typingLine([], 'es')).toBeNull();
    expect(typingLine(['Sam'], 'es')).toBe('Sam está escribiendo…');
    expect(typingLine(['Sam', 'Alex'], 'es')).toBe('Sam y Alex están escribiendo…');
    expect(typingLine(['Sam', 'Alex', 'Kim'], 'es')).toBe('Varias personas están escribiendo…');
  });
});
