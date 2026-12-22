import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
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
 * Pinning a comment to the top of its issue. Done when: a member pins one
 * and everyone sees it marked with who pinned it; pinning another takes its
 * place, so an issue has one at most; unpinning clears it; a guest cannot
 * pin; and a comment in another workspace is not found.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function setup() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const project = await createProject(owner, workspace.id);
  const issue = (
    await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'The lift is stuck' },
    })
  ).json().issue as { id: string };
  const say = async (body: string) =>
    (
      await request(`/workspaces/${workspace.id}/issues/${issue.id}/comments`, {
        method: 'POST',
        actor: owner,
        payload: { body },
      })
    ).json().comment as { id: string };
  const first = await say('Engineer booked for Monday');
  const second = await say('Use the stairs by the post room until then');
  return { owner, member, guest, workspace, issue, first, second };
}

const pin = (actor: Actor, workspaceId: string, commentId: string, on = true) =>
  request(`/workspaces/${workspaceId}/comments/${commentId}/pin`, {
    method: on ? 'PUT' : 'DELETE',
    actor,
  });

type Listed = { id: string; pinnedAt: string | null; pinnedByName: string | null };

async function listed(actor: Actor, workspaceId: string, issueId: string) {
  const response = await request(`/workspaces/${workspaceId}/issues/${issueId}/comments`, {
    actor,
  });
  return response.json().comments as Listed[];
}

const pinnedOf = (comments: Listed[]) => comments.filter((c) => c.pinnedAt !== null);

describe('pinning a comment', () => {
  test('a member pins one, and everyone sees it with who pinned it', async () => {
    const { member, guest, workspace, issue, second } = await setup();
    const pinned = await pin(member, workspace.id, second.id);
    expect(pinned.statusCode).toBe(200);

    const seen = pinnedOf(await listed(guest, workspace.id, issue.id));
    expect(seen.map((c) => [c.id, c.pinnedByName])).toEqual([[second.id, 'Member']]);
  });

  test('pinning another takes its place, and unpinning clears it', async () => {
    const { owner, member, workspace, issue, first, second } = await setup();
    await pin(member, workspace.id, first.id);
    await pin(owner, workspace.id, second.id);
    let seen = pinnedOf(await listed(owner, workspace.id, issue.id));
    expect(seen.map((c) => [c.id, c.pinnedByName])).toEqual([[second.id, 'Owner']]);

    // Pinning it again changes nothing, not even who pinned it.
    await pin(member, workspace.id, second.id);
    seen = pinnedOf(await listed(owner, workspace.id, issue.id));
    expect(seen[0]?.pinnedByName).toBe('Owner');

    expect((await pin(member, workspace.id, second.id, false)).statusCode).toBe(200);
    expect(pinnedOf(await listed(owner, workspace.id, issue.id))).toEqual([]);
  });

  test('two pins at once still leave one', async () => {
    const { owner, member, workspace, issue, first, second } = await setup();
    const answers = await Promise.all([
      pin(owner, workspace.id, first.id),
      pin(member, workspace.id, second.id),
    ]);
    expect(answers.map((a) => a.statusCode)).toEqual([200, 200]);
    expect(pinnedOf(await listed(owner, workspace.id, issue.id))).toHaveLength(1);
  });

  test('a guest cannot pin or unpin', async () => {
    const { member, guest, workspace, first } = await setup();
    expect((await pin(guest, workspace.id, first.id)).statusCode).toBe(403);
    await pin(member, workspace.id, first.id);
    expect((await pin(guest, workspace.id, first.id, false)).statusCode).toBe(403);
  });

  test('a comment in another workspace is not found', async () => {
    const { workspace, first } = await setup();
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger);
    expect((await pin(stranger, theirs.id, first.id)).statusCode).toBe(404);
    // Outside the workspace, the workspace itself is not found.
    expect((await pin(stranger, workspace.id, first.id)).statusCode).toBe(404);
  });
});
