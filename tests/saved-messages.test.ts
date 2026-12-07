import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { savedMessages } from '@robis/database';
import { SAVED_MESSAGES_MAX } from '@robis/shared';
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

type Saved = { id: string; body: string; authorName: string; channelName: string; saved: boolean };

/** A room with a message from the owner, and a member and a guest there too. */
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
  const say = async (body: string) =>
    (
      await request(`${base}/channels/${channel.id}/messages`, {
        method: 'POST',
        actor: owner,
        payload: { body },
      })
    ).json().message as { id: string };
  const message = await say('The launch checklist is in the doc');
  return { owner, member, guest, workspace, base, channel, say, message };
}

const save = (actor: Actor, base: string, messageId: string, method: 'PUT' | 'DELETE' = 'PUT') =>
  request(`${base}/messages/${messageId}/save`, { method, actor });

const savedOf = async (actor: Actor, base: string) =>
  ((await request(`${base}/saved-messages`, { actor })).json() as { saved: Saved[] }).saved;

describe('saved messages', () => {
  test('saved, it is on your list with its room and author, and reads as saved for you alone', async () => {
    const { owner, member, base, channel, message } = await setup();
    expect((await save(member, base, message.id)).statusCode).toBe(204);

    const list = await savedOf(member, base);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: message.id,
      body: 'The launch checklist is in the doc',
      authorName: 'Owner',
      channelName: 'team',
      saved: true,
    });
    expect(await savedOf(owner, base)).toEqual([]);

    const history = async (actor: Actor) =>
      (
        (await request(`${base}/channels/${channel.id}/messages`, { actor })).json() as {
          messages: { id: string; saved: boolean }[];
        }
      ).messages.find((m) => m.id === message.id)?.saved;
    expect(await history(member)).toBe(true);
    expect(await history(owner)).toBe(false);
  });

  test('saving twice is once; unsaved, it leaves the list', async () => {
    const { member, base, message } = await setup();
    await save(member, base, message.id);
    await save(member, base, message.id);
    expect(await savedOf(member, base)).toHaveLength(1);
    expect((await save(member, base, message.id, 'DELETE')).statusCode).toBe(204);
    expect(await savedOf(member, base)).toEqual([]);
  });

  test('the latest saved comes first, and a guest may save too', async () => {
    const { guest, base, say, message } = await setup();
    const later = await say('Retro on Friday');
    await save(guest, base, message.id);
    await save(guest, base, later.id);
    expect((await savedOf(guest, base)).map((s) => s.id)).toEqual([later.id, message.id]);
  });

  test('a deleted message leaves every list', async () => {
    const { owner, member, base, message } = await setup();
    await save(member, base, message.id);
    await request(`${base}/messages/${message.id}`, { method: 'DELETE', actor: owner });
    expect(await savedOf(member, base)).toEqual([]);
  });

  test('another workspace’s message, a made-up id, or a stranger: not found or refused', async () => {
    const { base, message } = await setup();
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger);
    expect((await save(stranger, `/workspaces/${theirs.id}`, message.id)).statusCode).toBe(404);
    expect((await save(stranger, base, message.id)).statusCode).toBe(404);
    expect((await save(stranger, `/workspaces/${theirs.id}`, 'nope')).statusCode).toBe(404);
  });

  test(`at most ${SAVED_MESSAGES_MAX} saved in a workspace`, async () => {
    const { workspace, member, base, say, message } = await setup();
    const { ownerDb } = await getHarness();
    const others = await Promise.all(
      Array.from({ length: SAVED_MESSAGES_MAX }, (_, n) => say(`Note ${n}`)),
    );
    await ownerDb
      .insert(savedMessages)
      .values(
        others.map((m) => ({ userId: member.id, messageId: m.id, workspaceId: workspace.id })),
      );
    expect((await save(member, base, message.id)).statusCode).toBe(400);
    await save(member, base, others[0]!.id, 'DELETE');
    expect((await save(member, base, message.id)).statusCode).toBe(204);
  });
});
