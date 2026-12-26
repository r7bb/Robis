import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { RELATED_MAX } from '@robis/shared';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Related to: two issues in one workspace linked with no direction. Both
 * list it, linking twice keeps one, either side removes it, an issue is
 * never related to itself, and a guest may look but not link.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Related = { related: { id: string; key: string; title: string; status: string }[] };

async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const file = async (title: string) => {
    const made = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title },
    });
    return made.json().issue as { id: string };
  };
  return { owner, workspace, ws, file };
}

const relate = (actor: Actor, ws: string, issueId: string, otherId: string) =>
  request(`${ws}/issues/${issueId}/related`, { method: 'POST', actor, payload: { otherId } });

const listOf = async (actor: Actor, ws: string, issueId: string) =>
  (await request(`${ws}/issues/${issueId}/related`, { actor })).json<Related>().related;

describe('related to', () => {
  test('both sides list the link, twice is once, and either side removes it', async () => {
    const { owner, ws, file } = await board();
    const login = await file('Login fails on Safari');
    const cookies = await file('Cookie banner covers the form');
    const made = await relate(owner, ws, login.id, cookies.id);
    expect(made.statusCode).toBe(201);
    expect(made.json<Related>().related.map((r) => r.title)).toEqual([
      'Cookie banner covers the form',
    ]);
    expect((await listOf(owner, ws, cookies.id)).map((r) => r.id)).toEqual([login.id]);

    // From the other side, the same pair: still one link.
    expect((await relate(owner, ws, cookies.id, login.id)).statusCode).toBe(201);
    expect(await listOf(owner, ws, login.id)).toHaveLength(1);

    const removed = await request(`${ws}/issues/${cookies.id}/related/${login.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(removed.statusCode).toBe(200);
    expect(removed.json<Related>().related).toEqual([]);
    expect(await listOf(owner, ws, login.id)).toEqual([]);
  });

  test('never itself, and at most the limit', async () => {
    const { owner, ws, file } = await board();
    const hub = await file('Hub');
    const self = await relate(owner, ws, hub.id, hub.id);
    expect(self.statusCode).toBe(400);
    expect(self.json<{ error: string }>().error).toBe('self');
    for (let n = 0; n < RELATED_MAX; n++) {
      const spoke = await file(`Spoke ${n}`);
      expect((await relate(owner, ws, hub.id, spoke.id)).statusCode).toBe(201);
    }
    const extra = await file('One too many');
    const refused = await relate(owner, ws, extra.id, hub.id);
    expect(refused.statusCode).toBe(409);
    expect(refused.json<{ error: string }>().error).toBe('too_many');
  });

  test('a deleted issue leaves the list', async () => {
    const { owner, ws, file } = await board();
    const keep = await file('Keep');
    const gone = await file('Gone');
    await relate(owner, ws, keep.id, gone.id);
    await request(`${ws}/issues/${gone.id}`, { method: 'DELETE', actor: owner });
    expect(await listOf(owner, ws, keep.id)).toEqual([]);
  });

  test('another workspace’s issue is not found, and a guest may look but not link', async () => {
    const { owner, workspace, ws, file } = await board();
    const mine = await file('Mine');
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    const theirProject = await createProject(stranger, theirs.id);
    const foreign = (
      await request(`/workspaces/${theirs.id}/projects/${theirProject.id}/issues`, {
        method: 'POST',
        actor: stranger,
        payload: { title: 'Theirs' },
      })
    ).json().issue as { id: string };
    expect((await relate(owner, ws, mine.id, foreign.id)).statusCode).toBe(404);
    expect((await listOf(stranger, `/workspaces/${theirs.id}`, foreign.id)).length).toBe(0);

    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    const other = await file('Other');
    expect((await relate(guest, ws, mine.id, other.id)).statusCode).toBe(403);
    expect((await request(`${ws}/issues/${mine.id}/related`, { actor: guest })).statusCode).toBe(
      200,
    );
  });
});
