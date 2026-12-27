import { describe, expect, test } from 'bun:test';
import { type HuddleSocket, huddleRelay } from '@robis/realtime/huddle-relay';
import { HUDDLE_MAX_PEOPLE, type HuddlePlace, type HuddleSignal } from '@robis/shared';

/**
 * The gateway's side of a huddle, without a database: who may join, who
 * hears that one is on, and that a handshake goes only from one person in a
 * huddle to another in the same one, here or through another gateway.
 */

const ROOM_ID = '3f6b0e4c-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
const DIRECT_ID = '5a6b0e4c-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
const ROOM: HuddlePlace = { kind: 'room', id: ROOM_ID };
const DIRECT: HuddlePlace = { kind: 'direct', id: DIRECT_ID };
const offer: HuddleSignal = {
  kind: 'description',
  description: { type: 'offer', sdp: 'v=0\r\n' },
};

type FakeSocket = HuddleSocket & { got: Record<string, unknown>[] };

let counter = 0;
/** A socket with a uuid connection id, as the gateway gives each one. */
function socket(userId: string, workspaceId: string | null, readsChannels = true): FakeSocket {
  counter += 1;
  const got: Record<string, unknown>[] = [];
  return {
    data: {
      connectionId: `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`,
      userId,
      name: userId,
      workspaceId,
      readsChannels,
    },
    send: (message: string) => got.push(JSON.parse(message)),
    got,
  };
}

const ofType = (s: FakeSocket, type: string) => s.got.filter((m) => m.type === type);
const last = (s: FakeSocket, type: string) => ofType(s, type).at(-1);

function setUp(all: FakeSocket[], options: { directPeople?: string[]; instanceId?: string } = {}) {
  const published: Record<string, unknown>[] = [];
  const directPeople = options.directPeople ?? ['sam', 'alex'];
  const relay = huddleRelay({
    instanceId: options.instanceId ?? 'here',
    sockets: () => all,
    // Rooms: anyone here who reads rooms, in the room's workspace w1;
    // direct: its participants alone.
    mayEnter: async (who, place) =>
      who.workspaceId === 'w1' &&
      (place.kind === 'room' ? who.readsChannels : directPeople.includes(who.userId)),
    directPeople: async () => directPeople,
    publish: async (message) => {
      published.push(message as Record<string, unknown>);
    },
    iceServers: () => [{ urls: ['stun:stun.example.org:3478'] }],
  });
  return { relay, published };
}

describe('joining', () => {
  test('starts a huddle, answers with who is in and the servers, and tells the room', async () => {
    const sam = socket('sam', 'w1');
    const alex = socket('alex', 'w1');
    const guest = socket('guest', 'w1', false);
    const elsewhere = socket('zoe', 'w2');
    const { relay, published } = setUp([sam, alex, guest, elsewhere]);

    await relay.handle(sam, { type: 'huddle.join', place: ROOM });

    expect(last(sam, 'huddle.joined')).toMatchObject({
      workspaceId: 'w1',
      place: ROOM,
      you: sam.data.connectionId,
      people: [{ peerId: sam.data.connectionId, userId: 'sam', muted: false, sharing: false }],
      iceServers: [{ urls: ['stun:stun.example.org:3478'] }],
    });
    expect(last(alex, 'huddle.state')).toMatchObject({ place: ROOM, people: [{ userId: 'sam' }] });
    // A guest reads no rooms, and another workspace hears nothing.
    expect(guest.got).toEqual([]);
    expect(elsewhere.got).toEqual([]);
    expect(published).toEqual([
      expect.objectContaining({ kind: 'huddle.upsert', connectionId: sam.data.connectionId }),
    ]);
  });

  test('is refused for a room someone may not read, or before they join a workspace', async () => {
    const guest = socket('guest', 'w1', false);
    const nowhere = socket('sam', null);
    const { relay } = setUp([guest, nowhere]);
    await relay.handle(guest, { type: 'huddle.join', place: ROOM });
    expect(last(guest, 'huddle.refused')).toMatchObject({ reason: 'not_allowed' });
    await relay.handle(nowhere, { type: 'huddle.join', place: ROOM });
    expect(last(nowhere, 'error')).toBeDefined();
    expect(relay.size).toBe(0);
  });

  test('says when the huddle is full', async () => {
    const people = Array.from({ length: HUDDLE_MAX_PEOPLE + 1 }, (_, i) => socket(`p${i}`, 'w1'));
    const { relay } = setUp(people);
    for (const person of people) await relay.handle(person, { type: 'huddle.join', place: ROOM });
    expect(last(people.at(-1)!, 'huddle.refused')).toMatchObject({ reason: 'full' });
    expect(relay.size).toBe(HUDDLE_MAX_PEOPLE);
  });

  test('refuses a malformed message out loud, and does nothing with it', async () => {
    const sam = socket('sam', 'w1');
    const { relay } = setUp([sam]);
    await relay.handle(sam, { type: 'huddle.join', place: { kind: 'room', id: 'general' } });
    expect(last(sam, 'error')).toMatchObject({ message: 'Malformed huddle message' });
    expect(relay.size).toBe(0);
  });

  test('the same person in another tab takes the place of the first, which is told', async () => {
    const first = socket('sam', 'w1');
    const second = socket('sam', 'w1');
    const { relay } = setUp([first, second]);
    await relay.handle(first, { type: 'huddle.join', place: ROOM });
    await relay.handle(second, { type: 'huddle.join', place: ROOM });
    expect(last(first, 'huddle.ended')).toMatchObject({ reason: 'elsewhere' });
    expect(last(second, 'huddle.state')).toMatchObject({
      people: [{ peerId: second.data.connectionId }],
    });
  });

  test('too many joins and changes at once are refused as too fast', async () => {
    const sam = socket('sam', 'w1');
    const { relay } = setUp([sam]);
    for (let i = 0; i < 12; i++) await relay.handle(sam, { type: 'huddle.update', muted: true });
    expect(ofType(sam, 'huddle.refused').some((m) => m.reason === 'too_fast')).toBe(true);
  });
});

describe('a direct conversation’s huddle', () => {
  test('is heard of by its participants alone', async () => {
    const sam = socket('sam', 'w1');
    const alex = socket('alex', 'w1');
    const owner = socket('olivia', 'w1');
    const { relay } = setUp([sam, alex, owner], { directPeople: ['sam', 'alex'] });
    await relay.handle(sam, { type: 'huddle.join', place: DIRECT });
    expect(last(alex, 'huddle.state')).toMatchObject({ place: DIRECT });
    expect(owner.got).toEqual([]);
    await relay.handle(owner, { type: 'huddle.join', place: DIRECT });
    expect(last(owner, 'huddle.refused')).toMatchObject({ reason: 'not_allowed' });
    await relay.handle(owner, { type: 'huddle.look', place: DIRECT });
    expect(ofType(owner, 'huddle.state')).toEqual([]);
  });
});

describe('looking', () => {
  test('tells the one who asked who is in, without joining', async () => {
    const sam = socket('sam', 'w1');
    const alex = socket('alex', 'w1');
    const { relay } = setUp([sam, alex]);
    await relay.handle(sam, { type: 'huddle.join', place: ROOM });
    alex.got.length = 0;
    await relay.handle(alex, { type: 'huddle.look', place: ROOM });
    expect(alex.got).toEqual([
      expect.objectContaining({
        type: 'huddle.state',
        people: [expect.objectContaining({ userId: 'sam' })],
      }),
    ]);
    expect(relay.size).toBe(1);
  });
});

describe('a handshake', () => {
  async function twoIn() {
    const sam = socket('sam', 'w1');
    const alex = socket('alex', 'w1');
    const bystander = socket('bea', 'w1');
    const other = socket('olga', 'w1');
    const setup = setUp([sam, alex, bystander, other]);
    await setup.relay.handle(sam, { type: 'huddle.join', place: ROOM });
    await setup.relay.handle(alex, { type: 'huddle.join', place: ROOM });
    await setup.relay.handle(other, {
      type: 'huddle.join',
      place: { kind: 'room', id: '7b6b0e4c-1a2b-4c3d-8e9f-0a1b2c3d4e5f' },
    });
    return { sam, alex, bystander, other, ...setup };
  }

  test('goes to the one person it is for, in the same huddle, saying who from', async () => {
    const { relay, sam, alex, bystander } = await twoIn();
    await relay.handle(sam, { type: 'huddle.signal', to: alex.data.connectionId, signal: offer });
    expect(ofType(alex, 'huddle.signal')).toEqual([
      { type: 'huddle.signal', workspaceId: 'w1', from: sam.data.connectionId, signal: offer },
    ]);
    expect(ofType(sam, 'huddle.signal')).toEqual([]);
    expect(ofType(bystander, 'huddle.signal')).toEqual([]);
  });

  test('goes nowhere from someone not in the huddle, or to someone in another', async () => {
    const { relay, alex, bystander, other, sam } = await twoIn();
    await relay.handle(bystander, {
      type: 'huddle.signal',
      to: alex.data.connectionId,
      signal: offer,
    });
    await relay.handle(sam, { type: 'huddle.signal', to: other.data.connectionId, signal: offer });
    expect(ofType(alex, 'huddle.signal')).toEqual([]);
    expect(ofType(other, 'huddle.signal')).toEqual([]);
  });

  test('stops once the other has left', async () => {
    const { relay, sam, alex } = await twoIn();
    await relay.handle(alex, { type: 'huddle.leave' });
    await relay.handle(sam, { type: 'huddle.signal', to: alex.data.connectionId, signal: offer });
    expect(ofType(alex, 'huddle.signal')).toEqual([]);
    expect(last(sam, 'huddle.state')).toMatchObject({ people: [{ userId: 'sam' }] });
  });

  test('for someone on another gateway goes there, and is passed on only if they are in it', async () => {
    // Two gateways sharing what they publish, as the presence channel does.
    const sam = socket('sam', 'w1');
    const alex = socket('alex', 'w1');
    const here = setUp([sam], { instanceId: 'here' });
    const there = setUp([alex], { instanceId: 'there' });
    const pass = async (from: typeof here, to: typeof there) => {
      for (const message of from.published.splice(0)) {
        await to.relay.fromPeer(message as Parameters<typeof to.relay.fromPeer>[0]);
      }
    };
    await here.relay.handle(sam, { type: 'huddle.join', place: ROOM });
    await pass(here, there);
    await there.relay.handle(alex, { type: 'huddle.join', place: ROOM });
    await pass(there, here);
    expect(last(sam, 'huddle.state')).toMatchObject({
      people: [{ userId: 'sam' }, { userId: 'alex' }],
    });

    await here.relay.handle(sam, {
      type: 'huddle.signal',
      to: alex.data.connectionId,
      signal: offer,
    });
    expect(here.published).toEqual([
      expect.objectContaining({ kind: 'huddle.signal', to: alex.data.connectionId }),
    ]);
    await pass(here, there);
    expect(ofType(alex, 'huddle.signal')).toEqual([
      { type: 'huddle.signal', workspaceId: 'w1', from: sam.data.connectionId, signal: offer },
    ]);

    // A made-up message from a gateway for someone not in that huddle goes nowhere.
    await there.relay.fromPeer({
      kind: 'huddle.signal',
      instanceId: 'elsewhere',
      workspaceId: 'w1',
      from: '00000000-0000-4000-8000-999999999999',
      to: alex.data.connectionId,
      signal: JSON.stringify(offer),
      packed: false,
    });
    expect(ofType(alex, 'huddle.signal')).toHaveLength(1);
  });
});

describe('cleaning up', () => {
  test('a connection that goes is out of its huddle, and the others hear it', async () => {
    const sam = socket('sam', 'w1');
    const alex = socket('alex', 'w1');
    const { relay, published } = setUp([sam, alex]);
    await relay.handle(sam, { type: 'huddle.join', place: ROOM });
    await relay.leave(sam.data.connectionId);
    relay.forget(sam.data.connectionId);
    expect(last(alex, 'huddle.state')).toMatchObject({ people: [] });
    expect(published.at(-1)).toMatchObject({ kind: 'huddle.remove' });
    expect(relay.size).toBe(0);
  });

  test('someone no longer allowed in the place is taken out when looked at again', async () => {
    const sam = socket('sam', 'w1');
    const alex = socket('alex', 'w1');
    const people = ['sam', 'alex'];
    const { relay } = setUp([sam, alex], { directPeople: people });
    await relay.handle(sam, { type: 'huddle.join', place: DIRECT });
    await relay.handle(alex, { type: 'huddle.join', place: DIRECT });
    people.splice(people.indexOf('alex'), 1);
    await relay.recheck(alex);
    await relay.recheck(sam);
    expect(last(alex, 'huddle.ended')).toMatchObject({ reason: 'removed' });
    expect(last(sam, 'huddle.state')).toMatchObject({ people: [{ userId: 'sam' }] });
  });

  test('a gateway that says goodbye takes its people out', async () => {
    const sam = socket('sam', 'w1');
    const { relay } = setUp([sam]);
    await relay.fromPeer({
      kind: 'huddle.upsert',
      instanceId: 'there',
      connectionId: '00000000-0000-4000-8000-888888888888',
      workspaceId: 'w1',
      place: ROOM,
      userId: 'alex',
      name: 'alex',
      muted: false,
      sharing: false,
      joinedAt: 1,
    });
    expect(last(sam, 'huddle.state')).toMatchObject({ people: [{ userId: 'alex' }] });
    await relay.instanceGone('there');
    expect(last(sam, 'huddle.state')).toMatchObject({ people: [] });
  });
});

describe('sharing a screen', () => {
  test('one at a time: the second is refused', async () => {
    const sam = socket('sam', 'w1');
    const alex = socket('alex', 'w1');
    const { relay } = setUp([sam, alex]);
    await relay.handle(sam, { type: 'huddle.join', place: ROOM });
    await relay.handle(alex, { type: 'huddle.join', place: ROOM });
    await relay.handle(sam, { type: 'huddle.update', sharing: true });
    await relay.handle(alex, { type: 'huddle.update', sharing: true });
    expect(last(alex, 'huddle.refused')).toMatchObject({ reason: 'sharing_taken' });
    expect(last(alex, 'huddle.state')).toMatchObject({
      people: [
        { userId: 'sam', sharing: true },
        { userId: 'alex', sharing: false },
      ],
    });
  });
});
