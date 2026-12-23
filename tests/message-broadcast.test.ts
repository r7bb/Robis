import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { messages, notifications, subscribeToEvents } from '@robis/database';
import { BROADCAST_ROOMS_MAX, type ServerEvent } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import postgres from 'postgres';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
  TEST_URL,
} from './harness.ts';

/**
 * One message to several rooms at once: the same words land in each room
 * named, as a message of its own, or in none of them. Every room must be
 * in the caller's workspace; whoever may post a message may send one this
 * way; each copy is announced to its room as a single message is, while
 * whoever it names is told once, at the first room, not once per room;
 * and it has its own small budget a minute.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Sent = { id: string; channelId: string; body: string; authorName: string };

async function rooms() {
  const owner = await createActor('Owner');
  const ana = await createActor('Ana');
  const gus = await createActor('Gus');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, ana, 'MEMBER');
  await addMember(owner, workspace.id, gus, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  const open = async (name: string) =>
    (await request(`${ws}/channels`, { method: 'POST', actor: owner, payload: { name } })).json()
      .channel.id as string;
  const design = await open('design');
  const ops = await open('ops');
  const sales = await open('sales');
  const broadcast = (actor: Actor, payload: Record<string, unknown>) =>
    request(`${ws}/messages/broadcast`, { method: 'POST', actor, payload });
  const inRoom = async (actor: Actor, channelId: string) =>
    (await request(`${ws}/channels/${channelId}/messages`, { actor })).json().messages as Sent[];
  return { owner, ana, gus, workspace, ws, design, ops, sales, broadcast, inRoom };
}

async function mentionsOf(userId: string) {
  const { ownerDb: db } = await getHarness();
  return db
    .select()
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.kind, 'mention')));
}

async function allMessages() {
  const { ownerDb: db } = await getHarness();
  return db.select().from(messages);
}

describe('sending one message to several rooms', () => {
  test('the same words land in each room named, in the order named', async () => {
    const { ana, design, ops, sales, broadcast, inRoom } = await rooms();
    const response = await broadcast(ana, {
      body: 'Release is Thursday at noon',
      channelIds: [ops, design, sales],
    });
    expect(response.statusCode).toBe(201);
    const sent = response.json().messages as Sent[];
    expect(sent.map((message) => message.channelId)).toEqual([ops, design, sales]);
    expect(new Set(sent.map((message) => message.id)).size).toBe(3);
    for (const message of sent) {
      expect(message).toMatchObject({ body: 'Release is Thursday at noon', authorName: 'Ana' });
    }
    for (const room of [design, ops, sales]) {
      const read = await inRoom(ana, room);
      expect(read.map((message) => message.body)).toEqual(['Release is Thursday at noon']);
    }
  });

  test('a room in another workspace refuses the whole message, and nothing is posted', async () => {
    const { ana, design, ops, broadcast } = await rooms();
    const stranger = await createActor('Stranger');
    const elsewhere = await createWorkspace(stranger, 'Elsewhere');
    const theirs = (
      await request(`/workspaces/${elsewhere.id}/channels`, { actor: stranger })
    ).json().channels[0].id as string;
    const response = await broadcast(ana, { body: 'Hello all', channelIds: [design, theirs, ops] });
    expect(response.statusCode).toBe(404);
    expect(await allMessages()).toEqual([]);
  });

  test('a room that does not exist refuses the whole message', async () => {
    const { ana, design, broadcast } = await rooms();
    const response = await broadcast(ana, {
      body: 'Hello all',
      channelIds: [design, crypto.randomUUID()],
    });
    expect(response.statusCode).toBe(404);
    expect(await allMessages()).toEqual([]);
  });

  test(`at most ${BROADCAST_ROOMS_MAX} rooms, each named once`, async () => {
    const { ana, design, broadcast, ws, owner } = await rooms();
    const many: string[] = [];
    for (let index = 0; index < BROADCAST_ROOMS_MAX + 1; index += 1) {
      const made = await request(`${ws}/channels`, {
        method: 'POST',
        actor: owner,
        payload: { name: `room-${index}` },
      });
      many.push(made.json().channel.id as string);
    }
    const tooMany = await broadcast(ana, { body: 'Hi', channelIds: many });
    expect(tooMany.statusCode).toBe(400);
    const twice = await broadcast(ana, {
      body: 'Hi',
      channelIds: [design, design.toUpperCase()],
    });
    expect(twice.statusCode).toBe(400);
    const none = await broadcast(ana, { body: 'Hi', channelIds: [] });
    expect(none.statusCode).toBe(400);
    expect(await allMessages()).toEqual([]);
    const most = await broadcast(ana, {
      body: 'Hi',
      channelIds: many.slice(0, BROADCAST_ROOMS_MAX),
    });
    expect(most.statusCode).toBe(201);
  });

  test('the words are held to the same rules as one message', async () => {
    const { ana, design, ops, broadcast } = await rooms();
    const blank = await broadcast(ana, { body: '   ', channelIds: [design, ops] });
    expect(blank.statusCode).toBe(400);
    const long = await broadcast(ana, { body: 'x'.repeat(4001), channelIds: [design, ops] });
    expect(long.statusCode).toBe(400);
    expect(await allMessages()).toEqual([]);
  });

  test('whoever may post a message may send one this way, and no one else', async () => {
    const { gus, design, ops, broadcast, ws } = await rooms();
    const guest = await broadcast(gus, { body: 'Thanks all', channelIds: [design, ops] });
    expect(guest.statusCode).toBe(201);

    const stranger = await createActor('Stranger');
    const single = await request(`${ws}/channels/${design}/messages`, {
      method: 'POST',
      actor: stranger,
      payload: { body: 'Hello' },
    });
    const many = await broadcast(stranger, { body: 'Hello', channelIds: [design, ops] });
    expect(many.statusCode).toBe(single.statusCode);
    expect(many.statusCode).toBeGreaterThanOrEqual(400);
    const signedOut = await request(`${ws}/messages/broadcast`, {
      method: 'POST',
      payload: { body: 'Hello', channelIds: [design] },
    });
    expect(signedOut.statusCode).toBe(401);
  });

  test('a mention is one notice, at the first room, saying how many more rooms it went to', async () => {
    const { ana, owner, design, ops, sales, broadcast } = await rooms();
    const response = await broadcast(ana, {
      body: `@${owner.username} the release notes are up`,
      channelIds: [design, ops, sales],
    });
    const sent = response.json().messages as Sent[];
    const told = await mentionsOf(owner.id);
    expect(told).toHaveLength(1);
    const [notice] = told;
    expect(notice!.entityId).toBe(sent[0]!.id);
    expect(notice!.dedupeKey).toBe(`mention:message:${sent[0]!.id}`);
    expect(JSON.parse(String(notice!.payload))).toMatchObject({
      channelId: design,
      messageId: sent[0]!.id,
      title: '#design and 2 more rooms',
      excerpt: `@${owner.username} the release notes are up`,
    });
  });

  test('sent to two rooms, the notice names the other as one more room', async () => {
    const { ana, owner, design, ops, broadcast } = await rooms();
    await broadcast(ana, { body: `@${owner.username} see this`, channelIds: [ops, design] });
    const told = await mentionsOf(owner.id);
    expect(told).toHaveLength(1);
    expect(JSON.parse(String(told[0]!.payload))).toMatchObject({
      channelId: ops,
      title: '#ops and 1 more room',
    });
  });

  test('a single message still tells whoever it names once, naming its room', async () => {
    const { ana, owner, design, ws } = await rooms();
    const response = await request(`${ws}/channels/${design}/messages`, {
      method: 'POST',
      actor: ana,
      payload: { body: `@${owner.username} one room only` },
    });
    const told = await mentionsOf(owner.id);
    expect(told).toHaveLength(1);
    expect(told[0]!.entityId).toBe(response.json().message.id);
    expect(JSON.parse(String(told[0]!.payload))).toMatchObject({
      channelId: design,
      title: '#design',
    });
  });

  test('someone outside the workspace is never told, however many rooms it went to', async () => {
    const { ana, design, ops, sales, broadcast } = await rooms();
    const stranger = await createActor('Stranger');
    await broadcast(ana, {
      body: `@${stranger.username} hello`,
      channelIds: [design, ops, sales],
    });
    expect(await mentionsOf(stranger.id)).toEqual([]);
  });

  test('six a minute, then it waits', async () => {
    const { ana, design, ops, broadcast } = await rooms();
    const statuses: number[] = [];
    for (let index = 0; index < 7; index += 1) {
      statuses.push(
        (await broadcast(ana, { body: `Note ${index}`, channelIds: [design, ops] })).statusCode,
      );
    }
    expect(statuses.slice(0, 6).every((status) => status === 201)).toBe(true);
    expect(statuses[6]).toBe(429);
  });
});

describe('live', () => {
  test('each copy reaches its room on the event a single message has', async () => {
    const { ana, design, ops, broadcast } = await rooms();
    const listener = postgres(TEST_URL, { max: 1, onnotice: () => {} });
    const heard: ServerEvent[] = [];
    const stop = await subscribeToEvents(listener, (event) => heard.push(event));
    try {
      const response = await broadcast(ana, { body: 'Standup moved', channelIds: [design, ops] });
      const sent = response.json().messages as Sent[];
      for (let tries = 0; tries < 50 && heard.length < 2; tries += 1) {
        await Bun.sleep(20);
      }
      const created = heard.filter((event) => event.type === 'message.created');
      expect(
        created.map((event) => ('messageId' in event ? event.messageId : null)).sort(),
      ).toEqual(sent.map((message) => message.id).sort());
      expect(
        created.map((event) => ('channelId' in event ? event.channelId : null)).sort(),
      ).toEqual([design, ops].sort());
    } finally {
      await stop();
      await listener.end();
    }
  });
});
