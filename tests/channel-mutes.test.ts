import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { notifications } from '@robis/database';
import { and, eq } from 'drizzle-orm';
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

/**
 * Muting a chat room, as Slack has it: yours alone, it is listed as muted
 * with its count kept (so the app can leave it out of what waits), and
 * unmuting puts it back. Another workspace's room is not found.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function room() {
  const me = await createActor('Me');
  const them = await createActor('Them');
  const workspace = await createWorkspace(me);
  await addMember(me, workspace.id, them, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  const made = await request(`${ws}/channels`, {
    method: 'POST',
    actor: me,
    payload: { name: 'random' },
  });
  return { me, them, ws, channelId: made.json().channel.id as string };
}

type Room = { channelId: string; unread: number; muted: boolean };
const roomFor = async (actor: Actor, ws: string, channelId: string) => {
  const { rooms } = (await request(`${ws}/channel-reads`, { actor })).json() as { rooms: Room[] };
  return rooms.find((r) => r.channelId === channelId)!;
};

describe('muting a room', () => {
  test('a muted room says so and keeps its count; unmuting puts it back', async () => {
    const { me, them, ws, channelId } = await room();
    await request(`${ws}/channels/${channelId}/messages`, {
      method: 'POST',
      actor: them,
      payload: { body: 'Lunch?' },
    });
    expect(await roomFor(me, ws, channelId)).toMatchObject({ unread: 1, muted: false });

    const muted = await request(`${ws}/channels/${channelId}/mute`, { method: 'PUT', actor: me });
    expect(muted.statusCode).toBe(204);
    // Twice is once.
    await request(`${ws}/channels/${channelId}/mute`, { method: 'PUT', actor: me });
    expect(await roomFor(me, ws, channelId)).toMatchObject({ unread: 1, muted: true });

    const back = await request(`${ws}/channels/${channelId}/mute`, { method: 'DELETE', actor: me });
    expect(back.statusCode).toBe(204);
    expect((await roomFor(me, ws, channelId)).muted).toBe(false);
  });

  test('yours alone: someone else still hears the room', async () => {
    const { me, them, ws, channelId } = await room();
    await request(`${ws}/channels/${channelId}/mute`, { method: 'PUT', actor: me });
    expect((await roomFor(them, ws, channelId)).muted).toBe(false);
  });

  test('a guest may mute too; another workspace’s room is not found', async () => {
    const { them, ws, channelId } = await room();
    expect(
      (await request(`${ws}/channels/${channelId}/mute`, { method: 'PUT', actor: them }))
        .statusCode,
    ).toBe(204);
    const outsider = await createActor('Outsider');
    const theirs = await createWorkspace(outsider, 'Theirs');
    const across = await request(`/workspaces/${theirs.id}/channels/${channelId}/mute`, {
      method: 'PUT',
      actor: outsider,
    });
    expect(across.statusCode).toBe(404);
  });

  test('a mention in a muted room still tells you', async () => {
    const { me, them, ws, channelId } = await room();
    await request(`${ws}/channels/${channelId}/mute`, { method: 'PUT', actor: me });
    await request(`${ws}/channels/${channelId}/messages`, {
      method: 'POST',
      actor: them,
      payload: { body: `@${me.username} a question for you` },
    });
    const { ownerDb } = await getHarness();
    const told = await ownerDb
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, me.id), eq(notifications.kind, 'mention')));
    expect(told).toHaveLength(1);
  });
});
