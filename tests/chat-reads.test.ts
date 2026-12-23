import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { channelReads } from '@robis/database';
import { firstUnread, placeBefore } from '@robis/web/features/chat/chat-place.ts';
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
 * Chat keeps your place: what others wrote since you read a room is its
 * unread count, marking it read clears it (and never moves back), and a
 * reaction is one per kind per person, shown with whether it is yours.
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
    payload: { name: 'ops' },
  });
  return { me, them, ws, channelId: made.json().channel.id as string };
}

const say = async (actor: Actor, ws: string, channelId: string, body: string) =>
  (
    await request(`${ws}/channels/${channelId}/messages`, {
      method: 'POST',
      actor,
      payload: { body },
    })
  ).json().message as { id: string };

const unreadIn = async (actor: Actor, ws: string, channelId: string) => {
  const { rooms } = (await request(`${ws}/channel-reads`, { actor })).json() as {
    rooms: { channelId: string; unread: number; lastReadAt: string | null }[];
  };
  return rooms.find((r) => r.channelId === channelId)!;
};

describe('unread', () => {
  test('what others wrote waits as unread; your own never does', async () => {
    const { me, them, ws, channelId } = await room();
    await say(me, ws, channelId, 'Mine');
    await say(them, ws, channelId, 'One');
    await say(them, ws, channelId, 'Two');
    expect((await unreadIn(me, ws, channelId)).unread).toBe(2);
    expect((await unreadIn(them, ws, channelId)).unread).toBe(1);
  });

  test('marking read clears it, and later messages count again', async () => {
    const { me, them, ws, channelId } = await room();
    await say(them, ws, channelId, 'Before');
    const marked = await request(`${ws}/channels/${channelId}/read`, { method: 'PUT', actor: me });
    expect(marked.statusCode).toBe(200);
    const read = await unreadIn(me, ws, channelId);
    expect(read).toMatchObject({ unread: 0, lastReadAt: marked.json().lastReadAt });
    await say(them, ws, channelId, 'After');
    expect((await unreadIn(me, ws, channelId)).unread).toBe(1);
  });

  test('a mark never moves back', async () => {
    const { me, ws, channelId } = await room();
    await request(`${ws}/channels/${channelId}/read`, { method: 'PUT', actor: me });
    const { ownerDb } = await getHarness();
    const ahead = new Date(Date.now() + 60_000);
    await ownerDb
      .update(channelReads)
      .set({ lastReadAt: ahead })
      .where(and(eq(channelReads.channelId, channelId), eq(channelReads.userId, me.id)));
    const again = await request(`${ws}/channels/${channelId}/read`, { method: 'PUT', actor: me });
    expect(again.json().lastReadAt).toBe(ahead.toISOString());
  });

  test('another workspace’s room is not found, and its counts are not listed', async () => {
    const { ws, channelId } = await room();
    const other = await createActor('Other');
    const theirs = await createWorkspace(other, 'Theirs');
    const into = await request(`${ws}/channels/${channelId}/read`, { method: 'PUT', actor: other });
    expect(into.statusCode).toBe(404);
    const across = await request(`/workspaces/${theirs.id}/channels/${channelId}/read`, {
      method: 'PUT',
      actor: other,
    });
    expect(across.statusCode).toBe(404);
    const listed = (
      await request(`/workspaces/${theirs.id}/channel-reads`, { actor: other })
    ).json();
    expect(listed.rooms.map((r: { channelId: string }) => r.channelId)).not.toContain(channelId);
  });
});

describe('mark unread', () => {
  const unreadFrom = (actor: Actor, ws: string, channelId: string, messageId: string) =>
    request(`${ws}/channels/${channelId}/unread`, {
      method: 'PUT',
      actor,
      payload: { messageId },
    });

  test('from a message, it and what came after wait as unread again', async () => {
    const { me, them, ws, channelId } = await room();
    await say(them, ws, channelId, 'One');
    // Places are kept to the millisecond: messages a few apart, as people write them.
    await Bun.sleep(3);
    const two = await say(them, ws, channelId, 'Two');
    await say(them, ws, channelId, 'Three');
    await request(`${ws}/channels/${channelId}/read`, { method: 'PUT', actor: me });
    expect((await unreadIn(me, ws, channelId)).unread).toBe(0);

    const marked = await unreadFrom(me, ws, channelId, two.id);
    expect(marked.statusCode).toBe(200);
    expect(marked.json().unread).toBe(2);
    // The place the app works out for itself, so "New" lands on that message.
    const listed = (await request(`${ws}/channels/${channelId}/messages`, { actor: me })).json();
    const shown = listed.messages.find((m: { id: string }) => m.id === two.id);
    expect(marked.json().lastReadAt).toBe(placeBefore(shown.createdAt));
    const oldestFirst = [...listed.messages].reverse();
    expect(firstUnread(oldestFirst, marked.json().lastReadAt, me.id)).toBe(two.id);
    const place = await unreadIn(me, ws, channelId);
    expect(place).toMatchObject({ unread: 2, lastReadAt: marked.json().lastReadAt });
  });

  test('works on a room never opened, and moves the place back past a read', async () => {
    const { me, them, ws, channelId } = await room();
    const first = await say(them, ws, channelId, 'First');
    await say(them, ws, channelId, 'Second');
    expect((await unreadFrom(me, ws, channelId, first.id)).json().unread).toBe(2);
    await request(`${ws}/channels/${channelId}/read`, { method: 'PUT', actor: me });
    expect((await unreadFrom(me, ws, channelId, first.id)).json().unread).toBe(2);
  });

  test('a message from another room, or not a message, is not found', async () => {
    const { me, them, ws, channelId } = await room();
    const other = await request(`${ws}/channels`, {
      method: 'POST',
      actor: me,
      payload: { name: 'elsewhere' },
    });
    const elsewhere = other.json().channel.id as string;
    const there = await say(them, ws, elsewhere, 'Over here');
    expect((await unreadFrom(me, ws, channelId, there.id)).statusCode).toBe(404);
    expect((await unreadFrom(me, ws, channelId, 'not-a-uuid')).statusCode).toBe(404);
    expect((await unreadFrom(me, ws, channelId, crypto.randomUUID())).statusCode).toBe(404);
  });

  test('another workspace cannot move your place', async () => {
    const { them, ws, channelId } = await room();
    const message = await say(them, ws, channelId, 'Hello');
    const outsider = await createActor('Outsider');
    await createWorkspace(outsider, 'Theirs');
    expect((await unreadFrom(outsider, ws, channelId, message.id)).statusCode).toBe(404);
  });
});

describe('read receipts', () => {
  const readersOf = async (actor: Actor, ws: string, channelId: string) =>
    request(`${ws}/channels/${channelId}/readers`, { actor });

  test('lists how far each other member has read, never yourself', async () => {
    const { me, them, ws, channelId } = await room();
    await say(me, ws, channelId, 'Is it out?');
    expect((await readersOf(me, ws, channelId)).json().readers).toEqual([]);

    const marked = await request(`${ws}/channels/${channelId}/read`, {
      method: 'PUT',
      actor: them,
    });
    await request(`${ws}/channels/${channelId}/read`, { method: 'PUT', actor: me });
    const listed = await readersOf(me, ws, channelId);
    expect(listed.statusCode).toBe(200);
    expect(listed.json().readers).toEqual([
      { userId: them.id, lastReadAt: marked.json().lastReadAt },
    ]);
  });

  test('someone who left is not shown', async () => {
    const { me, them, ws, channelId } = await room();
    await request(`${ws}/channels/${channelId}/read`, { method: 'PUT', actor: them });
    const left = await request(`${ws}/members/${them.id}`, { method: 'DELETE', actor: me });
    expect(left.statusCode).toBeLessThan(300);
    expect((await readersOf(me, ws, channelId)).json().readers).toEqual([]);
  });

  test("another workspace's room is not found", async () => {
    const { ws, channelId } = await room();
    const outsider = await createActor('Outsider');
    const theirs = await createWorkspace(outsider, 'Theirs');
    expect((await readersOf(outsider, ws, channelId)).statusCode).toBe(404);
    const across = await readersOf(outsider, `/workspaces/${theirs.id}`, channelId);
    expect(across.statusCode).toBe(404);
  });
});

describe('reactions', () => {
  test('one per kind per person, counted, with yours marked, and shown on the list', async () => {
    const { me, them, ws, channelId } = await room();
    const message = await say(them, ws, channelId, 'Shipped');
    const path = `${ws}/messages/${message.id}/reactions`;
    await request(`${path}/party`, { method: 'PUT', actor: me });
    await request(`${path}/party`, { method: 'PUT', actor: me });
    const both = await request(`${path}/party`, { method: 'PUT', actor: them });
    expect(both.json().reactions).toEqual([{ reaction: 'party', count: 2, mine: true }]);
    await request(`${path}/ok`, { method: 'PUT', actor: me });

    const listed = (await request(`${ws}/channels/${channelId}/messages`, { actor: me })).json();
    expect(listed.messages[0].reactions).toEqual([
      { reaction: 'ok', count: 1, mine: true },
      { reaction: 'party', count: 2, mine: true },
    ]);

    const off = await request(`${path}/party`, { method: 'DELETE', actor: me });
    expect(off.json().reactions).toEqual([
      { reaction: 'ok', count: 1, mine: true },
      { reaction: 'party', count: 1, mine: false },
    ]);
  });

  test('an unknown reaction, another workspace’s message, or signed out', async () => {
    const { me, them, ws, channelId } = await room();
    const message = await say(them, ws, channelId, 'Hello');
    const path = `${ws}/messages/${message.id}/reactions`;
    expect((await request(`${path}/shrug`, { method: 'PUT', actor: me })).statusCode).toBe(400);
    const other = await createActor('Other');
    const theirs = await createWorkspace(other, 'Theirs');
    const across = await request(`/workspaces/${theirs.id}/messages/${message.id}/reactions/ok`, {
      method: 'PUT',
      actor: other,
    });
    expect(across.statusCode).toBe(404);
    expect((await request(`${path}/ok`, { method: 'PUT' })).statusCode).toBe(401);
  });
});
