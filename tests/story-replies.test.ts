import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { notifications, stories } from '@robis/database';
import { STORY_REPLY_MAX_LENGTH } from '@robis/shared';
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
  turnOnSocialExtras,
} from './harness.ts';

/**
 * Replying to a story: a private word to its author, seen only by the two
 * of them, gone with the story. Robis has no direct messages on purpose, so
 * a reply is not a conversation: it lives as long as the story does. The
 * author is told in the Inbox, without the reply's words in it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Reply = { id: string; userId: string; body: string };

async function setUp() {
  const author = await createActor('Author');
  const workspace = await createWorkspace(author);
  await turnOnSocialExtras(author, workspace.id);
  const fan = await createActor('Fan');
  const other = await createActor('Other');
  await addMember(author, workspace.id, fan, 'MEMBER');
  await addMember(author, workspace.id, other, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const story = (
    await request(`${ws}/stories`, {
      method: 'POST',
      actor: author,
      payload: { body: 'Shipping the new board today', tone: 'sea' },
    })
  ).json().story as { id: string };
  const reply = (actor: Actor, body: string) =>
    request(`${ws}/stories/${story.id}/replies`, { method: 'POST', actor, payload: { body } });
  const repliesFor = async (actor: Actor) =>
    ((await request(`${ws}/stories`, { actor })).json().stories as { replies: Reply[] }[])[0]!
      .replies;
  return { author, fan, other, workspace, ws, story, reply, repliesFor };
}

describe('replying to a story', () => {
  test('the author sees every reply; each replier sees only their own', async () => {
    const { author, fan, other, reply, repliesFor } = await setUp();
    expect((await reply(fan, '  Looks great!  ')).statusCode).toBe(201);
    expect((await reply(other, 'Congrats')).statusCode).toBe(201);
    const byAuthor = await repliesFor(author);
    expect(byAuthor.map((r) => r.body)).toEqual(['Looks great!', 'Congrats']);
    expect((await repliesFor(fan)).map((r) => r.body)).toEqual(['Looks great!']);
    expect((await repliesFor(other)).map((r) => r.userId)).toEqual([other.id]);
  });

  test('the author is told in the Inbox, without the words', async () => {
    const { author, fan, story, reply } = await setUp();
    await reply(fan, 'A secret thought');
    const { ownerDb: db } = await getHarness();
    const told = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, author.id), eq(notifications.kind, 'story_reply')));
    expect(told).toHaveLength(1);
    expect(told[0]!.entityId).toBe(story.id);
    expect(JSON.stringify(told[0]!.payload)).not.toContain('secret');
  });

  test('not to your own story, not blank or too long, not to one that has gone', async () => {
    const { author, fan, story, reply } = await setUp();
    expect((await reply(author, 'Talking to myself')).statusCode).toBe(400);
    expect((await reply(fan, '   ')).statusCode).toBe(400);
    expect((await reply(fan, 'x'.repeat(STORY_REPLY_MAX_LENGTH + 1))).statusCode).toBe(400);
    const { ownerDb: db } = await getHarness();
    await db
      .update(stories)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(stories.id, story.id));
    expect((await reply(fan, 'Too late')).statusCode).toBe(404);
  });

  test('a stranger to the workspace gets not found', async () => {
    const { reply } = await setUp();
    expect((await reply(await createActor('Stranger'), 'Hi')).statusCode).toBe(404);
  });
});
