import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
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
 * Saving a post for later: a bookmark of your own, shown as saved to you
 * alone and listed under the feed's Saved tab, newest saved post first.
 * Nobody else learns what you saved.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Item = { kind: string; post?: { id: string; saved: boolean; body: string } };

async function setUp() {
  const author = await createActor('Author');
  const workspace = await createWorkspace(author);
  const reader = await createActor('Reader');
  await addMember(author, workspace.id, reader, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const post = async (body: string) =>
    (await request(`${ws}/posts`, { method: 'POST', actor: author, payload: { body } })).json()
      .post as { id: string };
  const save = (actor: Actor, postId: string, method: 'PUT' | 'DELETE' = 'PUT') =>
    request(`${ws}/posts/${postId}/save`, { method, actor });
  const feed = async (actor: Actor, scope: string) =>
    ((await request(`${ws}/feed?scope=${scope}`, { actor })).json().items as Item[]).flatMap(
      (item) => (item.post ? [item.post] : []),
    );
  return { author, reader, ws, post, save, feed };
}

describe('saving posts', () => {
  test('saved shows to the one who saved it, and only to them', async () => {
    const { author, reader, post, save, feed } = await setUp();
    const one = await post('Read this later');
    expect((await save(reader, one.id)).statusCode).toBe(204);
    // Saving again is the same as once.
    expect((await save(reader, one.id)).statusCode).toBe(204);
    expect((await feed(reader, 'everyone')).find((p) => p.id === one.id)?.saved).toBe(true);
    expect((await feed(author, 'everyone')).find((p) => p.id === one.id)?.saved).toBe(false);
  });

  test('the Saved tab lists your saved posts alone; unsaving takes it off', async () => {
    const { reader, post, save, feed } = await setUp();
    const kept = await post('Keep me');
    await post('Not this one');
    const also = await post('And me');
    await save(reader, kept.id);
    await save(reader, also.id);
    expect((await feed(reader, 'saved')).map((p) => p.body)).toEqual(['And me', 'Keep me']);
    expect((await save(reader, kept.id, 'DELETE')).statusCode).toBe(204);
    expect((await feed(reader, 'saved')).map((p) => p.body)).toEqual(['And me']);
    // Unsaving what was never saved is the same as having done it.
    expect((await save(reader, kept.id, 'DELETE')).statusCode).toBe(204);
  });

  test('a stranger to the workspace gets not found', async () => {
    const { post, save } = await setUp();
    const one = await post('Members only');
    expect((await save(await createActor('Stranger'), one.id)).statusCode).toBe(404);
  });
});
