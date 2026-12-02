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
 * Mentions on the feed: an @username in a post or a comment on one tells
 * that member, as a mention in an issue comment does. Never the author, never
 * someone outside the workspace, and once per post or comment, however often
 * it is edited.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function setUp() {
  const author = await createActor('Author');
  const workspace = await createWorkspace(author);
  const sam = await createActor('Sam');
  await addMember(author, workspace.id, sam, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const post = (body: string) =>
    request(`${ws}/posts`, { method: 'POST', actor: author, payload: { body } });
  const mentionsOf = async (actor: Actor) => {
    const { ownerDb: db } = await getHarness();
    return db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, actor.id), eq(notifications.kind, 'mention')));
  };
  return { author, sam, workspace, ws, post, mentionsOf };
}

describe('mentions on the feed', () => {
  test('a post with @username tells that member, linking to the post', async () => {
    const { author, sam, post, mentionsOf } = await setUp();
    const made = (await post(`Great work @${sam.username} on the launch`)).json().post as {
      id: string;
    };
    const told = await mentionsOf(sam);
    expect(told).toHaveLength(1);
    expect(told[0]!.actorId).toBe(author.id);
    const payload = told[0]!.payload as unknown as Record<string, unknown>;
    expect(payload.postId ?? JSON.parse(String(told[0]!.payload)).postId).toBe(made.id);
  });

  test('not the author, nor someone outside the workspace', async () => {
    const { author, post, mentionsOf } = await setUp();
    const stranger = await createActor('Stranger');
    await post(`Note to self @${author.username}, and hi @${stranger.username}`);
    expect(await mentionsOf(author)).toHaveLength(0);
    expect(await mentionsOf(stranger)).toHaveLength(0);
  });

  test('a comment mention tells them too; an edit tells only the newly mentioned, once', async () => {
    const { author, sam, ws, post, mentionsOf } = await setUp();
    const made = (await post('Launch notes')).json().post as { id: string };
    await request(`${ws}/posts/${made.id}/comments`, {
      method: 'POST',
      actor: sam,
      payload: { body: `Thanks @${author.username}!` },
    });
    expect(await mentionsOf(author)).toHaveLength(1);

    const edit = (body: string) =>
      request(`${ws}/posts/${made.id}`, { method: 'PATCH', actor: author, payload: { body } });
    await edit(`Launch notes, with @${sam.username}`);
    await edit(`Launch notes, with @${sam.username} again`);
    expect(await mentionsOf(sam)).toHaveLength(1);
  });
});
