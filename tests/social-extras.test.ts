import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, posts, stories, workspaces } from '@robis/database';
import { picturesHandler } from '@robis/worker/pictures';
import { shotsHandler } from '@robis/worker/shots';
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
import { mcpFetch } from './mcp-harness.ts';

/**
 * The Social extras pack (X6): stories, the picture a day and its memes,
 * and Different shots behind one owner's switch. Done when: a new workspace
 * has it off, a workspace from before the pack keeps what it had, course
 * mode turns off a pack nobody chose, and turning it on shows the extras
 * again, with nothing deleted in between.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const ws = (id: string) => `/workspaces/${id}`;

const workspaceOf = async (actor: Actor, id: string) =>
  (await request(ws(id), { actor })).json().workspace as {
    socialExtras: boolean | null;
    storiesEnabled: boolean;
  };

const postStory = (actor: Actor, id: string, body = 'Hello team') =>
  request(`${ws(id)}/stories`, { method: 'POST', actor, payload: { body, tone: 'sea' } });

const addAgent = (owner: Actor, id: string, payload: object) =>
  request(`${ws(id)}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Fun bot', role: 'MEMBER', ...payload },
  });

const setPack = (actor: Actor, id: string, enabled: boolean) =>
  request(`${ws(id)}/social-extras`, { method: 'PUT', actor, payload: { enabled } });

/** A workspace as one made before the pack is stored: nothing chosen. */
async function asBeforeThePack(id: string) {
  const { ownerDb } = await getHarness();
  await ownerDb.update(workspaces).set({ socialExtras: null }).where(eq(workspaces.id, id));
}

describe('a new workspace', () => {
  test('has the pack off: no stories, no shots or pictures agent, no meme', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    expect(await workspaceOf(owner, workspace.id)).toMatchObject({
      socialExtras: false,
      // Its own switch is untouched: the pack stands in front of it.
      storiesEnabled: true,
    });
    const posted = await postStory(owner, workspace.id);
    expect(posted.statusCode).toBe(409);
    expect(posted.json().error).toBe('stories_off');
    expect((await request(`${ws(workspace.id)}/stories`, { actor: owner })).statusCode).toBe(409);
    for (const payload of [{ shots: true }, { pictures: true }]) {
      const refused = await addAgent(owner, workspace.id, payload);
      expect(refused.statusCode).toBe(409);
      expect(refused.json().error).toBe('social_extras_off');
    }
    // An agent for anything else is still made.
    expect((await addAgent(owner, workspace.id, {})).statusCode).toBe(201);
    const meme = await request(`${ws(workspace.id)}/posts/photo`, {
      method: 'POST',
      actor: owner,
      payload: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
      headers: { 'content-type': 'image/jpeg', 'x-robis-meme-caption': 'Shipping%20it' },
    });
    expect(meme.statusCode).toBe(409);
    expect(meme.json().error).toBe('social_extras_off');
  });

  test('turning it on, the owner’s call alone, shows the extras; off again hides them, deleting nothing', async () => {
    const owner = await createActor('Owner');
    const admin = await createActor('Admin');
    const workspace = await createWorkspace(owner);
    await addMember(owner, workspace.id, admin, 'ADMIN');
    expect((await setPack(admin, workspace.id, true)).statusCode).toBe(403);

    const on = await setPack(owner, workspace.id, true);
    expect(on.statusCode).toBe(200);
    expect(on.json().socialExtras).toBe(true);
    expect((await workspaceOf(admin, workspace.id)).socialExtras).toBe(true);
    expect((await postStory(admin, workspace.id)).statusCode).toBe(201);
    expect((await addAgent(owner, workspace.id, { shots: true })).statusCode).toBe(201);
    const listed = await request(`${ws(workspace.id)}/stories`, { actor: owner });
    expect(listed.json().stories).toHaveLength(1);

    expect((await setPack(owner, workspace.id, false)).statusCode).toBe(200);
    expect((await request(`${ws(workspace.id)}/stories`, { actor: owner })).statusCode).toBe(409);
    const { ownerDb } = await getHarness();
    expect(
      await ownerDb.select().from(stories).where(eq(stories.workspaceId, workspace.id)),
    ).toHaveLength(1);
    expect((await setPack(owner, workspace.id, true)).statusCode).toBe(200);
    const back = await request(`${ws(workspace.id)}/stories`, { actor: owner });
    expect(back.json().stories).toHaveLength(1);

    const events = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.eventType, 'workspace.social_extras'),
        ),
      );
    expect(events.map((e) => JSON.parse(e.payload as unknown as string))).toEqual([
      { enabled: true },
      { enabled: false },
      { enabled: true },
    ]);
  });
});

describe('a workspace from before the pack', () => {
  test('keeps exactly what it had: stories as their own switch says, and its agents', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    await asBeforeThePack(workspace.id);
    expect((await workspaceOf(owner, workspace.id)).socialExtras).toBeNull();
    expect((await postStory(owner, workspace.id)).statusCode).toBe(201);
    expect((await addAgent(owner, workspace.id, { pictures: true })).statusCode).toBe(201);

    // Its own stories switch still rules it, as before.
    await request(`${ws(workspace.id)}/stories-enabled`, {
      method: 'PUT',
      actor: owner,
      payload: { enabled: false },
    });
    expect((await postStory(owner, workspace.id)).statusCode).toBe(409);
    expect((await workspaceOf(owner, workspace.id)).socialExtras).toBeNull();
  });
});

describe('course mode', () => {
  const courseOn = (owner: Actor, id: string) =>
    request(`${ws(id)}/course`, {
      method: 'PUT',
      actor: owner,
      payload: { on: true, timeZone: 'Europe/London' },
    });

  async function courseEvent(workspaceId: string) {
    const { ownerDb } = await getHarness();
    const [event] = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspaceId),
          eq(auditEvents.eventType, 'workspace.course_mode'),
        ),
      );
    return JSON.parse(event!.payload as unknown as string);
  }

  test('turns off a pack nobody chose, and says so in the trail', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    await asBeforeThePack(workspace.id);
    expect((await courseOn(owner, workspace.id)).statusCode).toBe(200);
    expect((await workspaceOf(owner, workspace.id)).socialExtras).toBe(false);
    expect((await postStory(owner, workspace.id)).statusCode).toBe(409);
    expect(await courseEvent(workspace.id)).toMatchObject({ socialExtrasTurnedOff: true });
  });

  test('a new course workspace has it off, and an owner’s choice of on is kept', async () => {
    const owner = await createActor('Owner');
    const fresh = await createWorkspace(owner, 'Course team');
    expect((await courseOn(owner, fresh.id)).statusCode).toBe(200);
    expect((await workspaceOf(owner, fresh.id)).socialExtras).toBe(false);

    const chosen = await createWorkspace(owner, 'Chosen team');
    await turnOnSocialExtras(owner, chosen.id);
    expect((await courseOn(owner, chosen.id)).statusCode).toBe(200);
    expect((await workspaceOf(owner, chosen.id)).socialExtras).toBe(true);
    expect(await courseEvent(chosen.id)).toMatchObject({ socialExtrasTurnedOff: false });
    expect((await postStory(owner, chosen.id)).statusCode).toBe(201);
  });
});

describe('the picture a day and Different shots', () => {
  test('the picture agent’s posts leave the feed with the pack off, and come back with it', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    await turnOnSocialExtras(owner, workspace.id);
    const agent = await addAgent(owner, workspace.id, { pictures: true });
    const agentId = agent.json().agent.id as string;
    const { ownerDb } = await getHarness();
    await ownerDb
      .insert(posts)
      .values({ workspaceId: workspace.id, authorId: agentId, kind: 'text', body: 'A lake' });
    const mine = await request(`${ws(workspace.id)}/posts`, {
      method: 'POST',
      actor: owner,
      payload: { body: 'Shipped it' },
    });
    expect(mine.statusCode).toBe(201);

    const bodies = async () =>
      (
        (await request(`${ws(workspace.id)}/feed`, { actor: owner })).json().items as {
          kind: string;
          post?: { body: string };
        }[]
      ).map((item) => item.post?.body);
    expect((await bodies()).sort()).toEqual(['A lake', 'Shipped it']);
    await setPack(owner, workspace.id, false);
    expect(await bodies()).toEqual(['Shipped it']);
    await setPack(owner, workspace.id, true);
    expect((await bodies()).sort()).toEqual(['A lake', 'Shipped it']);
  });

  test('the jobs leave a workspace with the pack off alone', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    await turnOnSocialExtras(owner, workspace.id);
    expect((await addAgent(owner, workspace.id, { shots: true, pictures: true })).statusCode).toBe(
      201,
    );
    await setPack(owner, workspace.id, false);
    const { workerDb, ownerDb } = await getHarness();

    await shotsHandler({ mcpUrl: 'http://mcp.internal', fetcher: mcpFetch })({}, { db: workerDb });
    expect(
      await ownerDb.select().from(stories).where(eq(stories.workspaceId, workspace.id)),
    ).toHaveLength(0);

    const asked: string[] = [];
    await picturesHandler({
      apiUrl: 'http://api.internal',
      fetcher: async (input: string) => {
        asked.push(input);
        return new Response('not found', { status: 404 });
      },
    })({}, { db: workerDb });
    // Nothing due: no library is even asked.
    expect(asked).toEqual([]);

    // On again, the shots job posts today's idea.
    await setPack(owner, workspace.id, true);
    await shotsHandler({ mcpUrl: 'http://mcp.internal', fetcher: mcpFetch })({}, { db: workerDb });
    expect(
      await ownerDb.select().from(stories).where(eq(stories.workspaceId, workspace.id)),
    ).toHaveLength(1);
  });
});
