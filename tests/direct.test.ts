import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  bodiesIn,
  directWorkspace,
  joined,
  say,
  startWith,
  turnOnDirect,
} from './direct-harness.ts';
import {
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Direct messages: a conversation read by its current participants and by
 * nobody else. These are the behaviours; `direct-access.test.ts` holds
 * every route to the 404 for everyone else, and `direct-canary.test.ts`
 * reads every other surface for a direct message's words.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

describe('the switch', () => {
  test('direct messages start off, and every route answers as if nothing were there', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const sam = await createActor('Sam');
    await addMember(owner, workspace.id, sam, 'MEMBER');

    const shown = await request(`/workspaces/${workspace.id}`, { actor: owner });
    expect(shown.json().workspace.directMessagesEnabled).toBe(false);
    const listed = await request(`/workspaces/${workspace.id}/direct`, { actor: owner });
    expect(listed.statusCode).toBe(404);
    expect(JSON.parse(listed.body)).toEqual({ error: 'not_found', message: 'Not found' });
    const started = await request(`/workspaces/${workspace.id}/direct`, {
      method: 'POST',
      actor: owner,
      payload: { userIds: [sam.id] },
    });
    expect(started.statusCode).toBe(404);
  });

  test('only an owner turns them on; an admin may not', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const admin = await createActor('Admin');
    await addMember(owner, workspace.id, admin, 'ADMIN');

    const refused = await request(`/workspaces/${workspace.id}/direct-messages-enabled`, {
      method: 'PUT',
      actor: admin,
      payload: { enabled: true },
    });
    expect(refused.statusCode).toBe(403);

    await turnOnDirect(owner, workspace.id);
    const shown = await request(`/workspaces/${workspace.id}`, { actor: admin });
    expect(shown.json().workspace.directMessagesEnabled).toBe(true);
    const events = await request(`/workspaces/${workspace.id}/audit/events`, { actor: owner });
    expect(events.body).toContain('workspace.direct_messages_enabled');
  });

  test('turning them off hides conversations without deleting them', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, id, 'Still here later?');

    await turnOnDirect(owner, workspace.id, false);
    const hidden = await request(`/workspaces/${workspace.id}/direct/${id}/messages`, {
      actor: ana,
    });
    expect(hidden.statusCode).toBe(404);

    await turnOnDirect(owner, workspace.id, true);
    expect(await bodiesIn(ana, workspace.id, id)).toEqual(['Still here later?']);
  });
});

describe('a 1:1', () => {
  test('two members start, write, read and see what waits unread', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, id, 'Lunch at one?');
    await say(sam, workspace.id, id, 'The usual place');

    const anaList = await request(`/workspaces/${workspace.id}/direct`, { actor: ana });
    expect(anaList.statusCode).toBe(200);
    expect(anaList.json().conversations).toHaveLength(1);
    expect(anaList.json().conversations[0]).toMatchObject({
      id,
      isGroup: false,
      people: [{ id: sam.id, name: 'Sam', left: false }],
      readOnly: false,
      unread: 2,
    });
    // Your own words wait for nobody.
    const samList = await request(`/workspaces/${workspace.id}/direct`, { actor: sam });
    expect(samList.json().conversations[0].unread).toBe(0);

    expect(await bodiesIn(ana, workspace.id, id)).toEqual(['Lunch at one?', 'The usual place']);
    const read = await request(`/workspaces/${workspace.id}/direct/${id}/read`, {
      method: 'PUT',
      actor: ana,
    });
    expect(read.statusCode).toBe(200);
    const after = await request(`/workspaces/${workspace.id}/direct`, { actor: ana });
    expect(after.json().conversations[0].unread).toBe(0);
  });

  test('a pair shares one conversation, whoever starts it', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const first = await startWith(sam, workspace.id, ana);
    const again = await request(`/workspaces/${workspace.id}/direct`, {
      method: 'POST',
      actor: ana,
      payload: { userIds: [sam.id] },
    });
    expect(again.json()).toMatchObject({ conversation: { id: first }, created: false });
  });

  test('a reply quotes a message of the same conversation only', async () => {
    const { workspace, sam, ana, owner } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const asked = await say(sam, workspace.id, id, 'Which day suits?\nAny is fine');
    const other = await startWith(sam, workspace.id, owner);
    const elsewhere = await say(sam, workspace.id, other, 'Elsewhere');

    const answered = await request(`/workspaces/${workspace.id}/direct/${id}/messages`, {
      method: 'POST',
      actor: ana,
      payload: { body: 'Thursday', replyToId: asked.id },
    });
    expect(answered.statusCode).toBe(201);
    expect(answered.json().message.replyTo).toMatchObject({
      id: asked.id,
      authorName: 'Sam',
      excerpt: 'Which day suits?…',
    });
    const across = await request(`/workspaces/${workspace.id}/direct/${id}/messages`, {
      method: 'POST',
      actor: ana,
      payload: { body: 'Sneaky', replyToId: elsewhere.id },
    });
    expect(across.statusCode).toBe(404);
  });

  test('nobody starts one with themselves, an agent or someone outside', async () => {
    const { owner, workspace, sam } = await directWorkspace();
    const self = await request(`/workspaces/${workspace.id}/direct`, {
      method: 'POST',
      actor: sam,
      payload: { userIds: [sam.id] },
    });
    expect(self.statusCode).toBe(400);

    const stranger = await createActor('Stranger');
    const outside = await request(`/workspaces/${workspace.id}/direct`, {
      method: 'POST',
      actor: sam,
      payload: { userIds: [stranger.id] },
    });
    expect(outside.statusCode).toBe(404);

    const agent = await request(`/workspaces/${workspace.id}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Helper', role: 'MEMBER' },
    });
    const withAgent = await request(`/workspaces/${workspace.id}/direct`, {
      method: 'POST',
      actor: sam,
      payload: { userIds: [agent.json().agent.id] },
    });
    expect(withAgent.statusCode).toBe(404);
  });

  test('a guest answers but does not start', async () => {
    const { owner, workspace, sam } = await directWorkspace();
    const guest = await joined(owner, workspace.id, 'Guest', 'GUEST');
    const refused = await request(`/workspaces/${workspace.id}/direct`, {
      method: 'POST',
      actor: guest,
      payload: { userIds: [sam.id] },
    });
    expect(refused.statusCode).toBe(403);

    const id = await startWith(sam, workspace.id, guest);
    await say(sam, workspace.id, id, 'Welcome aboard');
    await say(guest, workspace.id, id, 'Thank you');
    expect(await bodiesIn(sam, workspace.id, id)).toEqual(['Welcome aboard', 'Thank you']);
  });
});

describe('leaving the workspace', () => {
  test('ends access at once, closes the pair, and rejoining restores nothing', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, id, 'Before you go');

    const left = await request(`/workspaces/${workspace.id}/members/me`, {
      method: 'DELETE',
      actor: ana,
    });
    expect(left.statusCode).toBe(204);

    // Sam keeps the words, read-only, with Ana marked as gone.
    const kept = await request(`/workspaces/${workspace.id}/direct/${id}`, { actor: sam });
    expect(kept.json().conversation).toMatchObject({
      readOnly: true,
      people: [{ id: ana.id, left: true }],
    });
    const closed = await request(`/workspaces/${workspace.id}/direct/${id}/messages`, {
      method: 'POST',
      actor: sam,
      payload: { body: 'Hello?' },
    });
    expect(closed.statusCode).toBe(409);

    await addMember(owner, workspace.id, ana, 'MEMBER');
    const back = await request(`/workspaces/${workspace.id}/direct/${id}/messages`, {
      actor: ana,
    });
    expect(back.statusCode).toBe(404);
    const list = await request(`/workspaces/${workspace.id}/direct`, { actor: ana });
    expect(list.json().conversations).toEqual([]);

    // A new 1:1 between the same two starts empty.
    const fresh = await startWith(sam, workspace.id, ana);
    expect(fresh).not.toBe(id);
    expect(await bodiesIn(ana, workspace.id, fresh)).toEqual([]);
  });

  test('removal by an admin ends access the same way', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    await say(ana, workspace.id, id, 'Private words');

    const removed = await request(`/workspaces/${workspace.id}/members/${ana.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(removed.statusCode).toBe(204);
    await addMember(owner, workspace.id, ana, 'MEMBER');
    const back = await request(`/workspaces/${workspace.id}/direct/${id}/messages`, {
      actor: ana,
    });
    expect(back.statusCode).toBe(404);
  });
});
