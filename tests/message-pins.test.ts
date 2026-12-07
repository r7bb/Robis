import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { messages } from '@robis/database';
import { PINS_PER_CHANNEL } from '@robis/shared';
import { eq } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

beforeEach(resetDatabase);
afterAll(closeHarness);

type Message = { id: string; body: string; pinnedAt: string | null; authorName: string };
type Pin = Message & { pinnedAt: string; pinnedByName: string | null };

/** A room with a message from the owner, a member and a guest there too. */
async function setup() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const base = `/workspaces/${workspace.id}`;
  const channel = (
    await request(`${base}/channels`, { method: 'POST', actor: owner, payload: { name: 'team' } })
  ).json().channel as { id: string };
  const say = async (body: string, actor: Actor = owner) =>
    (
      await request(`${base}/channels/${channel.id}/messages`, {
        method: 'POST',
        actor,
        payload: { body },
      })
    ).json().message as Message;
  const message = await say('The release checklist lives in the doc');
  return { owner, member, guest, workspace, base, channel, say, message };
}

const pin = (actor: Actor, base: string, messageId: string, method: 'PUT' | 'DELETE' = 'PUT') =>
  request(`${base}/messages/${messageId}/pin`, { method, actor });

const pinsOf = async (actor: Actor, base: string, channelId: string) =>
  ((await request(`${base}/channels/${channelId}/pins`, { actor })).json() as { pins: Pin[] }).pins;

describe('pinned messages', () => {
  test('a member pins a message: the room lists it, with who pinned it, and it reads as pinned', async () => {
    const { owner, member, base, channel, message } = await setup();
    expect(message.pinnedAt).toBeNull();

    const pinned = await pin(member, base, message.id);
    expect(pinned.statusCode).toBe(200);
    expect((pinned.json() as { message: Message }).message.pinnedAt).not.toBeNull();

    const pins = await pinsOf(owner, base, channel.id);
    expect(pins).toHaveLength(1);
    expect(pins[0]).toMatchObject({
      id: message.id,
      body: 'The release checklist lives in the doc',
      authorName: 'Owner',
      pinnedByName: 'Member',
    });

    const history = (
      await request(`${base}/channels/${channel.id}/messages`, { actor: owner })
    ).json() as { messages: Message[] };
    expect(history.messages.find((m) => m.id === message.id)?.pinnedAt).not.toBeNull();
  });

  test('pinning twice keeps the first pin; unpinning takes it off the list', async () => {
    const { owner, member, base, channel, message } = await setup();
    await pin(member, base, message.id);
    const first = (await pinsOf(owner, base, channel.id))[0]!;
    await pin(owner, base, message.id);
    const again = (await pinsOf(owner, base, channel.id))[0]!;
    expect(again.pinnedAt).toBe(first.pinnedAt);
    expect(again.pinnedByName).toBe('Member');

    const unpinned = await pin(owner, base, message.id, 'DELETE');
    expect(unpinned.statusCode).toBe(200);
    expect((unpinned.json() as { message: Message }).message.pinnedAt).toBeNull();
    expect(await pinsOf(owner, base, channel.id)).toEqual([]);
  });

  test('the latest pinned comes first', async () => {
    const { owner, base, channel, say, message } = await setup();
    const later = await say('Demo moved to Friday');
    await pin(owner, base, message.id);
    await pin(owner, base, later.id);
    expect((await pinsOf(owner, base, channel.id)).map((p) => p.id)).toEqual([
      later.id,
      message.id,
    ]);
  });

  test('a guest sees the pins but may not pin or unpin', async () => {
    const { owner, guest, base, channel, message } = await setup();
    await pin(owner, base, message.id);
    expect(await pinsOf(guest, base, channel.id)).toHaveLength(1);
    expect((await pin(guest, base, message.id, 'DELETE')).statusCode).toBe(403);
    expect((await pin(guest, base, message.id)).statusCode).toBe(403);
  });

  test('another workspace’s message, a made-up id, or a stranger: not found or refused', async () => {
    const { base, message } = await setup();
    const stranger = await createActor('Stranger');
    const elsewhere = await createWorkspace(stranger);
    expect((await pin(stranger, `/workspaces/${elsewhere.id}`, message.id)).statusCode).toBe(404);
    expect((await pin(stranger, base, message.id)).statusCode).toBe(404);
    const { owner } = await setup();
    const own = await createWorkspace(owner, 'Mine');
    expect((await pin(owner, `/workspaces/${own.id}`, 'not-a-message')).statusCode).toBe(404);
  });

  test(`a room holds ${PINS_PER_CHANNEL} pins at most`, async () => {
    const { owner, base, channel, say, message } = await setup();
    // Already full: every other message in the room pinned straight in the database.
    const extra = await Promise.all(
      Array.from({ length: PINS_PER_CHANNEL }, (_, n) => say(`Note ${n + 1}`)),
    );
    const { ownerDb } = await getHarness();
    for (const row of extra) {
      await ownerDb.update(messages).set({ pinnedAt: new Date() }).where(eq(messages.id, row.id));
    }
    const refused = await pin(owner, base, message.id);
    expect(refused.statusCode).toBe(400);
    expect((await pinsOf(owner, base, channel.id)).length).toBe(PINS_PER_CHANNEL);

    // One off, and there is room again.
    await pin(owner, base, extra[0]!.id, 'DELETE');
    expect((await pin(owner, base, message.id)).statusCode).toBe(200);
  });

  test('the pins of a room that is not here: not found', async () => {
    const { owner, base } = await setup();
    const missing = await request(`${base}/channels/00000000-0000-4000-8000-000000000000/pins`, {
      actor: owner,
    });
    expect(missing.statusCode).toBe(404);
    expect((await request(`${base}/channels/nope/pins`, { actor: owner })).statusCode).toBe(404);
  });

  test('a pinned message deleted is gone from the pins', async () => {
    const { owner, base, channel, message } = await setup();
    await pin(owner, base, message.id);
    await request(`${base}/messages/${message.id}`, { method: 'DELETE', actor: owner });
    expect(await pinsOf(owner, base, channel.id)).toEqual([]);
  });
});
