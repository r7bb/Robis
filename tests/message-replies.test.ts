import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { excerptOf } from '@robis/api/message-replies';
import { REPLY_EXCERPT_MAX } from '@robis/shared';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Replies in chat: a message may answer another in its room, which is
 * quoted above it (who said it, the start of it) on the list and in the
 * answer to posting it; one in another room cannot be answered, and a
 * deleted original drops the quote but keeps the reply.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Quote = { id: string; authorName: string; excerpt: string; picture: boolean } | null;
type Listed = { id: string; body: string; replyTo: Quote };

async function room() {
  const ada = await createActor('Ada');
  const ben = await createActor('Ben');
  const workspace = await createWorkspace(ada);
  await addMember(ada, workspace.id, ben, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const made = await request(`${ws}/channels`, {
    method: 'POST',
    actor: ada,
    payload: { name: 'lunch' },
  });
  return { ada, ben, ws, channelId: made.json().channel.id as string };
}

const post = (actor: Actor, ws: string, channelId: string, body: string, replyToId?: string) =>
  request(`${ws}/channels/${channelId}/messages`, {
    method: 'POST',
    actor,
    payload: replyToId ? { body, replyToId } : { body },
  });

const listed = async (actor: Actor, ws: string, channelId: string) =>
  (await request(`${ws}/channels/${channelId}/messages`, { actor })).json().messages as Listed[];

describe('replies', () => {
  test('a reply carries a quote of what it answers, on posting and on the list', async () => {
    const { ada, ben, ws, channelId } = await room();
    const asked = (await post(ada, ws, channelId, 'Lunch at one?\nOr half past')).json().message;
    const answered = await post(ben, ws, channelId, 'One works', asked.id);
    expect(answered.statusCode).toBe(201);
    const quote = { id: asked.id, authorName: 'Ada', excerpt: 'Lunch at one?…', picture: false };
    expect(answered.json().message.replyTo).toEqual(quote);

    const messages = await listed(ada, ws, channelId);
    expect(messages.find((m) => m.body === 'One works')?.replyTo).toEqual(quote);
    expect(messages.find((m) => m.id === asked.id)?.replyTo).toBeNull();
  });

  test('a quote of a line of emoji keeps the room readable', async () => {
    const { ada, ben, ws, channelId } = await room();
    const faces = '😀'.repeat(REPLY_EXCERPT_MAX + 30);
    const asked = (await post(ada, ws, channelId, faces)).json().message;
    const answered = await post(ben, ws, channelId, 'Ha', asked.id);
    expect(answered.statusCode).toBe(201);
    const listing = await request(`${ws}/channels/${channelId}/messages`, { actor: ada });
    expect(listing.statusCode).toBe(200);
    const reply = (listing.json().messages as Listed[]).find((m) => m.body === 'Ha');
    expect([...(reply?.replyTo?.excerpt ?? '')].length).toBe(REPLY_EXCERPT_MAX + 1);
  });

  test('an edit to the original shows in the quote', async () => {
    const { ada, ben, ws, channelId } = await room();
    const asked = (await post(ada, ws, channelId, 'Lunch at one?')).json().message;
    await post(ben, ws, channelId, 'Sure', asked.id);
    await request(`${ws}/messages/${asked.id}`, {
      method: 'PATCH',
      actor: ada,
      payload: { body: 'Lunch at two?' },
    });
    const reply = (await listed(ben, ws, channelId)).find((m) => m.body === 'Sure');
    expect(reply?.replyTo?.excerpt).toBe('Lunch at two?');
  });

  test('a deleted original drops the quote and keeps the reply', async () => {
    const { ada, ben, ws, channelId } = await room();
    const asked = (await post(ada, ws, channelId, 'Lunch at one?')).json().message;
    await post(ben, ws, channelId, 'Sure', asked.id);
    const gone = await request(`${ws}/messages/${asked.id}`, { method: 'DELETE', actor: ada });
    expect(gone.statusCode).toBe(204);
    const messages = await listed(ben, ws, channelId);
    expect(messages.map((m) => [m.body, m.replyTo])).toEqual([['Sure', null]]);
  });

  test('a message in another room, or not a message, cannot be answered', async () => {
    const { ada, ben, ws, channelId } = await room();
    const other = await request(`${ws}/channels`, {
      method: 'POST',
      actor: ada,
      payload: { name: 'elsewhere' },
    });
    const elsewhere = other.json().channel.id as string;
    const there = (await post(ada, ws, elsewhere, 'Over here')).json().message;
    const across = await post(ben, ws, channelId, 'Hm', there.id);
    expect(across.statusCode).toBe(404);
    expect(across.json().message).toContain('replying to');
    expect((await post(ben, ws, channelId, 'Hm', crypto.randomUUID())).statusCode).toBe(404);
    expect((await post(ben, ws, channelId, 'Hm', 'not-a-uuid')).statusCode).toBe(400);
    // Nothing was posted by the refused replies.
    expect(await listed(ada, ws, channelId)).toEqual([]);
  });

  test('another workspace’s message cannot be answered from yours', async () => {
    const { ada, ws, channelId } = await room();
    const asked = (await post(ada, ws, channelId, 'Ours')).json().message;
    const eve = await createActor('Eve');
    const theirs = await createWorkspace(eve, 'Theirs');
    const tws = `/workspaces/${theirs.id}`;
    const made = await request(`${tws}/channels`, {
      method: 'POST',
      actor: eve,
      payload: { name: 'general-two' },
    });
    const reply = await post(eve, tws, made.json().channel.id, 'Peek', asked.id);
    expect(reply.statusCode).toBe(404);
  });
});

describe('quotes on the lists', () => {
  test('a pinned reply and a saved reply carry their quotes', async () => {
    const { ada, ben, ws, channelId } = await room();
    const asked = (await post(ada, ws, channelId, 'Lunch at one?')).json().message;
    const answer = (await post(ben, ws, channelId, 'One works', asked.id)).json().message;
    const quote = { id: asked.id, authorName: 'Ada', excerpt: 'Lunch at one?', picture: false };

    await request(`${ws}/messages/${answer.id}/pin`, { method: 'PUT', actor: ada });
    const pins = (await request(`${ws}/channels/${channelId}/pins`, { actor: ada })).json();
    expect(pins.pins.map((p: { replyTo: Quote }) => p.replyTo)).toEqual([quote]);

    await request(`${ws}/messages/${answer.id}/save`, { method: 'PUT', actor: ada });
    const saved = (await request(`${ws}/saved-messages`, { actor: ada })).json();
    expect(saved.saved.map((m: { replyTo: Quote }) => m.replyTo)).toEqual([quote]);
  });
});

describe('excerptOf', () => {
  test('the first line, cut at the limit with an ellipsis when there is more', () => {
    expect(excerptOf('Short')).toBe('Short');
    expect(excerptOf('  Two\nlines  ')).toBe('Two…');
    const long = 'a'.repeat(REPLY_EXCERPT_MAX + 20);
    expect(excerptOf(long)).toBe(`${'a'.repeat(REPLY_EXCERPT_MAX)}…`);
    expect(excerptOf('')).toBe('');
  });

  test('never splits an emoji in half, joined ones included', () => {
    const faces = '😀'.repeat(REPLY_EXCERPT_MAX + 5);
    expect([...excerptOf(faces)].length).toBe(REPLY_EXCERPT_MAX + 1);
    // A family is one emoji of several joined characters: kept whole.
    const family = '👨‍👩‍👧'.repeat(REPLY_EXCERPT_MAX + 5);
    expect(excerptOf(family)).toBe(`${'👨‍👩‍👧'.repeat(REPLY_EXCERPT_MAX)}…`);
  });
});
