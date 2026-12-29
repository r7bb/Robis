import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { expireStories, stories, storyReactions, storyReplies } from '@robis/database';
import { MAX_HIGHLIGHTS } from '@robis/shared';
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
 * Highlights: a story its author keeps on their profile past its day. The
 * story stays as it was; its replies and reactions still go at the end of
 * the day, as they always did, so a highlight keeps the picture and not
 * the conversation. Taken off, it goes at the next pass, as any story.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function setUp() {
  const author = await createActor('Author');
  const workspace = await createWorkspace(author);
  await turnOnSocialExtras(author, workspace.id);
  const fan = await createActor('Fan');
  await addMember(author, workspace.id, fan, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const tell = async (body: string) =>
    (
      await request(`${ws}/stories`, {
        method: 'POST',
        actor: author,
        payload: { body, tone: 'sea' },
      })
    ).json().story as { id: string };
  const highlight = (actor: Actor, storyId: string, method: 'PUT' | 'DELETE' = 'PUT') =>
    request(`${ws}/stories/${storyId}/highlight`, { method, actor });
  const highlightsOf = async (viewer: Actor, userId: string) =>
    ((await request(`${ws}/people/${userId}/highlights`, { actor: viewer })).json().stories as {
      id: string;
      body: string | null;
    }[]) ?? [];
  const age = async (storyId: string) => {
    const { ownerDb: db } = await getHarness();
    await db
      .update(stories)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(stories.id, storyId));
  };
  return { author, fan, workspace, ws, tell, highlight, highlightsOf, age };
}

describe('highlights', () => {
  test('the author keeps a story on their profile, where members see it', async () => {
    const { author, fan, tell, highlight, highlightsOf } = await setUp();
    const story = await tell('Demo day');
    expect((await highlight(author, story.id)).statusCode).toBe(204);
    expect((await highlightsOf(fan, author.id)).map((s) => s.body)).toEqual(['Demo day']);
  });

  test('past its day it stays, without its replies or reactions', async () => {
    const { author, fan, ws, tell, highlight, highlightsOf, age } = await setUp();
    const kept = await tell('Keep this');
    const gone = await tell('Let this go');
    await request(`${ws}/stories/${kept.id}/replies`, {
      method: 'POST',
      actor: fan,
      payload: { body: 'Lovely' },
    });
    await request(`${ws}/stories/${kept.id}/reaction`, {
      method: 'PUT',
      actor: fan,
      payload: { reaction: 'love' },
    });
    await highlight(author, kept.id);
    await age(kept.id);
    await age(gone.id);
    const { ownerDb: db } = await getHarness();
    await expireStories(db);

    expect((await highlightsOf(fan, author.id)).map((s) => s.id)).toEqual([kept.id]);
    const left = await db.select().from(stories);
    expect(left.map((s) => s.id)).toEqual([kept.id]);
    expect(await db.select().from(storyReplies)).toHaveLength(0);
    expect(await db.select().from(storyReactions)).toHaveLength(0);
    // A kept story is not on the stories bar: that is for today's.
    const bar = (await request(`${ws}/stories`, { actor: fan })).json().stories as unknown[];
    expect(bar).toHaveLength(0);
  });

  test('taken off a story past its day, it goes at the next pass', async () => {
    const { author, fan, tell, highlight, highlightsOf, age } = await setUp();
    const story = await tell('For a while');
    await highlight(author, story.id);
    await age(story.id);
    const { ownerDb: db } = await getHarness();
    await expireStories(db);
    expect((await highlight(author, story.id, 'DELETE')).statusCode).toBe(204);
    expect(await highlightsOf(fan, author.id)).toEqual([]);
    await expireStories(db);
    expect(await db.select().from(stories)).toHaveLength(0);
  });

  test('an admin can take down a highlight past its day', async () => {
    const { author, ws, tell, highlight, highlightsOf, age } = await setUp();
    const story = await tell('Not for long');
    await highlight(author, story.id);
    await age(story.id);
    const { ownerDb: db } = await getHarness();
    await expireStories(db);
    // The workspace's owner here is its author; a highlight is theirs to take down too.
    const taken = await request(`${ws}/stories/${story.id}`, { method: 'DELETE', actor: author });
    expect(taken.statusCode).toBe(204);
    expect(await highlightsOf(author, author.id)).toEqual([]);
  });

  test('only its author, a few at most, and members only', async () => {
    const { author, fan, tell, highlight } = await setUp();
    const story = await tell('Mine');
    expect((await highlight(fan, story.id)).statusCode).toBe(403);
    for (let i = 0; i < MAX_HIGHLIGHTS; i++) {
      await highlight(author, (await tell(`Story ${i}`)).id);
    }
    expect((await highlight(author, story.id)).statusCode).toBe(409);
    expect((await highlight(await createActor('Stranger'), story.id)).statusCode).toBe(404);
  });
});
