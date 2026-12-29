import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { stories } from '@robis/database';
import { STORY_REACTIONS } from '@robis/shared';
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
  turnOnSocialExtras,
} from './harness.ts';

/**
 * Reacting to a story: one quick reaction per person per story, changed or
 * taken back at will. Only the story's author sees who reacted and with
 * what; everyone else sees their own reaction alone. Nobody reacts to their
 * own story, nor to one that has gone.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function setUp() {
  const author = await createActor('Author');
  const workspace = await createWorkspace(author);
  await turnOnSocialExtras(author, workspace.id);
  const fan = await createActor('Fan');
  const other = await createActor('Other');
  await addMember(author, workspace.id, fan, 'MEMBER');
  await addMember(author, workspace.id, other, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const made = await request(`${ws}/stories`, {
    method: 'POST',
    actor: author,
    payload: { body: 'Shipping the new board today', tone: 'sea' },
  });
  const story = made.json().story as { id: string };
  const react = (actor: Actor, reaction: string) =>
    request(`${ws}/stories/${story.id}/reaction`, {
      method: 'PUT',
      actor,
      payload: { reaction },
    });
  const list = async (actor: Actor) =>
    (await request(`${ws}/stories`, { actor })).json().stories as {
      id: string;
      reactions: { userId: string; reaction: string }[];
    }[];
  return { author, fan, other, workspace, ws, story, react, list };
}

describe('reacting to a story', () => {
  test('one reaction each, changed by reacting again, taken back by deleting', async () => {
    const { author, fan, ws, story, react, list } = await setUp();
    expect(STORY_REACTIONS).toContain('fire');
    expect((await react(fan, 'fire')).statusCode).toBe(200);
    expect((await react(fan, 'love')).statusCode).toBe(200);
    const [seen] = await list(author);
    expect(seen!.reactions).toEqual([{ userId: fan.id, reaction: 'love' }]);

    const taken = await request(`${ws}/stories/${story.id}/reaction`, {
      method: 'DELETE',
      actor: fan,
    });
    expect(taken.statusCode).toBe(204);
    expect((await list(author))[0]!.reactions).toEqual([]);
    // Taking back a reaction that is not there is the same as having done it.
    expect(
      (await request(`${ws}/stories/${story.id}/reaction`, { method: 'DELETE', actor: fan }))
        .statusCode,
    ).toBe(204);
  });

  test('the author sees everyone’s; anyone else sees only their own', async () => {
    const { author, fan, other, react, list } = await setUp();
    await react(fan, 'fire');
    await react(other, 'laugh');
    const byAuthor = (await list(author))[0]!.reactions;
    expect(byAuthor).toHaveLength(2);
    expect(new Set(byAuthor.map((r) => r.userId))).toEqual(new Set([fan.id, other.id]));
    expect((await list(fan))[0]!.reactions).toEqual([{ userId: fan.id, reaction: 'fire' }]);
    expect((await list(other))[0]!.reactions).toEqual([{ userId: other.id, reaction: 'laugh' }]);
  });

  test('not to your own story, not with a made-up reaction, not to one that has gone', async () => {
    const { author, fan, story, react } = await setUp();
    expect((await react(author, 'fire')).statusCode).toBe(400);
    expect((await react(fan, 'shrug')).statusCode).toBe(400);
    const { ownerDb: db } = await getHarness();
    await db
      .update(stories)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(stories.id, story.id));
    expect((await react(fan, 'fire')).statusCode).toBe(404);
  });

  test('a stranger to the workspace gets not found', async () => {
    const { react } = await setUp();
    const stranger = await createActor('Stranger');
    expect((await react(stranger, 'fire')).statusCode).toBe(404);
  });
});
