import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { bodiesIn, directWorkspace, joined, say, startWith } from './direct-harness.ts';
import { type Actor, closeHarness, request, resetDatabase } from './harness.ts';

/**
 * Groups and leaving (slice 4): a group is three to eight people and new
 * every time, so nobody reads words written before they were in it.
 * Leaving is for good; a pair, or a group down to one, turns read-only.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Listed = { id: string; isGroup: boolean; readOnly: boolean; people: { left: boolean }[] };

async function listOf(actor: Actor, workspaceId: string): Promise<Listed[]> {
  const response = await request(`/workspaces/${workspaceId}/direct`, { actor });
  expect(response.statusCode).toBe(200);
  return response.json().conversations;
}

async function leave(actor: Actor, workspaceId: string, conversationId: string) {
  return request(`/workspaces/${workspaceId}/direct/${conversationId}/leave`, {
    method: 'POST',
    actor,
  });
}

async function directNotices(actor: Actor) {
  const response = await request('/notifications', { actor });
  return (response.json().notifications as { kind: string }[]).filter(
    (n) => n.kind === 'direct_message',
  );
}

describe('a group', () => {
  test('is three or more people, each reading and told; a second start is a new group', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana, owner);
    await say(sam, workspace.id, id, 'hello both');
    expect(await bodiesIn(ana, workspace.id, id)).toEqual(['hello both']);
    expect(await bodiesIn(owner, workspace.id, id)).toEqual(['hello both']);
    expect(await directNotices(ana)).toHaveLength(1);
    expect(await directNotices(owner)).toHaveLength(1);
    const [listed] = await listOf(ana, workspace.id);
    expect(listed).toMatchObject({ id, isGroup: true, readOnly: false });
    expect(listed?.people).toHaveLength(2);

    // The same three again: a new conversation, so someone added later could never read the first.
    const again = await startWith(sam, workspace.id, ana, owner);
    expect(again).not.toBe(id);
    expect(await bodiesIn(ana, workspace.id, again)).toEqual([]);
  });

  test('holds at most eight; each person named once, never yourself or an agent', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const more: Actor[] = [];
    for (const name of ['Bo', 'Cy', 'Di', 'Ed', 'Fay']) {
      more.push(await joined(owner, workspace.id, name, 'MEMBER'));
    }
    const seven = [ana, owner, ...more];
    const eight = await startWith(sam, workspace.id, ...seven);
    expect(eight).toBeTruthy();

    const extra = await joined(owner, workspace.id, 'Gus', 'MEMBER');
    const nine = await request(`/workspaces/${workspace.id}/direct`, {
      method: 'POST',
      actor: sam,
      payload: { userIds: [...seven, extra].map((p) => p.id) },
    });
    expect(nine.statusCode).toBe(400);

    const twice = await request(`/workspaces/${workspace.id}/direct`, {
      method: 'POST',
      actor: sam,
      payload: { userIds: [ana.id, ana.id] },
    });
    expect(twice.statusCode).toBe(400);

    const withSelf = await request(`/workspaces/${workspace.id}/direct`, {
      method: 'POST',
      actor: sam,
      payload: { userIds: [ana.id, sam.id] },
    });
    expect(withSelf.statusCode).toBe(400);

    const agent = await request(`/workspaces/${workspace.id}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Reader', role: 'MEMBER' },
    });
    const agentId = agent.json().agent.id as string;
    const withAgent = await request(`/workspaces/${workspace.id}/direct`, {
      method: 'POST',
      actor: sam,
      payload: { userIds: [ana.id, agentId] },
    });
    expect(withAgent.statusCode).toBe(404);
  });

  test('cannot be started by a guest', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const guest = await joined(owner, workspace.id, 'Guest', 'GUEST');
    const tried = await request(`/workspaces/${workspace.id}/direct`, {
      method: 'POST',
      actor: guest,
      payload: { userIds: [sam.id, ana.id] },
    });
    expect(tried.statusCode).toBeGreaterThanOrEqual(400);
    expect(await listOf(sam, workspace.id)).toEqual([]);
  });
});

describe('leaving a conversation', () => {
  test('a group carries on for the others, until one is left and it turns read-only', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana, owner);
    await say(sam, workspace.id, id, 'before');

    expect((await leave(ana, workspace.id, id)).statusCode).toBe(204);
    // Gone for Ana, the same 404 as for anyone else.
    const read = await request(`/workspaces/${workspace.id}/direct/${id}`, { actor: ana });
    expect(read.statusCode).toBe(404);
    expect(await listOf(ana, workspace.id)).toEqual([]);
    // Twice is the same 404: she is no longer in it.
    expect((await leave(ana, workspace.id, id)).statusCode).toBe(404);

    // The other two carry on; Ana's place shows as left.
    await say(owner, workspace.id, id, 'still here');
    const [forSam] = await listOf(sam, workspace.id);
    expect(forSam?.readOnly).toBe(false);
    expect(forSam?.people.filter((p) => p.left)).toHaveLength(1);
    expect(await directNotices(ana)).toEqual([]);

    await leave(owner, workspace.id, id);
    const [last] = await listOf(sam, workspace.id);
    expect(last?.readOnly).toBe(true);
    const tooLate = await request(`/workspaces/${workspace.id}/direct/${id}/messages`, {
      method: 'POST',
      actor: sam,
      payload: { body: 'anyone?' },
    });
    expect(tooLate.statusCode).toBe(409);
  });

  test('a pair turns read-only, and starting again begins a new conversation', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, id, 'the old words');
    await leave(ana, workspace.id, id);

    const [forSam] = await listOf(sam, workspace.id);
    expect(forSam).toMatchObject({ id, readOnly: true });

    const fresh = await startWith(ana, workspace.id, sam);
    expect(fresh).not.toBe(id);
    expect(await bodiesIn(ana, workspace.id, fresh)).toEqual([]);
  });

  test('takes away your waiting notices of it', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana, owner);
    await say(sam, workspace.id, id, 'one');
    expect(await directNotices(ana)).toHaveLength(1);
    await leave(ana, workspace.id, id);
    expect(await directNotices(ana)).toEqual([]);
    // Nor is she told of what comes after.
    await say(sam, workspace.id, id, 'two');
    expect(await directNotices(ana)).toEqual([]);
  });
});

describe('removal from the workspace', () => {
  test('ends a group for the one removed; it stays open while two remain', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const bo = await joined(owner, workspace.id, 'Bo', 'MEMBER');
    const id = await startWith(sam, workspace.id, ana, bo);
    await say(bo, workspace.id, id, 'hi all');
    await request(`/workspaces/${workspace.id}/members/${bo.id}`, {
      method: 'DELETE',
      actor: owner,
    });

    const [forSam] = await listOf(sam, workspace.id);
    expect(forSam).toMatchObject({ id, readOnly: false });
    // Bo's words stay for the others.
    expect(await bodiesIn(ana, workspace.id, id)).toEqual(['hi all']);
    await say(ana, workspace.id, id, 'bye Bo');
  });
});
