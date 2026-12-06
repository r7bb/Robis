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

beforeEach(resetDatabase);
afterAll(closeHarness);

/** A workspace with an issue the owner commented on, and a member and a guest in it. */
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
  const comment = (
    await request(`/workspaces/${workspace.id}/issues/${issue.id}/comments`, {
      method: 'POST',
      actor: owner,
      payload: { body: 'Engineer booked for Monday' },
    })
  ).json().comment as { id: string };
  return { owner, member, guest, workspace, issue, comment };
}

const react = (actor: Actor, workspaceId: string, commentId: string, reaction: string, on = true) =>
  request(`/workspaces/${workspaceId}/comments/${commentId}/reactions/${reaction}`, {
    method: on ? 'PUT' : 'DELETE',
    actor,
  });

async function listed(actor: Actor, workspaceId: string, issueId: string) {
  const response = await request(`/workspaces/${workspaceId}/issues/${issueId}/comments`, {
    actor,
  });
  return response.json().comments[0].reactions as {
    reaction: string;
    count: number;
    mine: boolean;
  }[];
}

describe('reacting to a comment', () => {
  test('a reaction shows on the comment, counted, marked as mine for whoever added it', async () => {
    const { owner, member, workspace, issue, comment } = await setup();

    const added = await react(member, workspace.id, comment.id, 'ok');
    expect(added.statusCode).toBe(200);
    expect(added.json().reactions).toEqual([{ reaction: 'ok', count: 1, mine: true }]);

    await react(owner, workspace.id, comment.id, 'ok');
    await react(owner, workspace.id, comment.id, 'done');
    expect(await listed(member, workspace.id, issue.id)).toEqual([
      { reaction: 'ok', count: 2, mine: true },
      { reaction: 'done', count: 1, mine: false },
    ]);
    expect(await listed(owner, workspace.id, issue.id)).toEqual([
      { reaction: 'ok', count: 2, mine: true },
      { reaction: 'done', count: 1, mine: true },
    ]);
  });

  test('adding the same reaction twice is one; taking it off leaves the others', async () => {
    const { owner, member, workspace, issue, comment } = await setup();
    await react(member, workspace.id, comment.id, 'love');
    await react(member, workspace.id, comment.id, 'love');
    await react(owner, workspace.id, comment.id, 'love');
    expect((await listed(member, workspace.id, issue.id))[0]).toEqual({
      reaction: 'love',
      count: 2,
      mine: true,
    });

    const off = await react(member, workspace.id, comment.id, 'love', false);
    expect(off.json().reactions).toEqual([{ reaction: 'love', count: 1, mine: false }]);
  });

  test('a guest may react, as a guest may comment', async () => {
    const { guest, workspace, comment } = await setup();
    const added = await react(guest, workspace.id, comment.id, 'eyes');
    expect(added.statusCode).toBe(200);
  });

  test('a new comment comes with no reactions', async () => {
    const { owner, workspace, issue } = await setup();
    const created = await request(`/workspaces/${workspace.id}/issues/${issue.id}/comments`, {
      method: 'POST',
      actor: owner,
      payload: { body: 'Another' },
    });
    expect(created.json().comment.reactions).toEqual([]);
  });
});

describe('what is refused', () => {
  test('a reaction that is not one of the six', async () => {
    const { member, workspace, comment } = await setup();
    expect((await react(member, workspace.id, comment.id, 'skull')).statusCode).toBe(400);
  });

  test('a stranger, and a comment from another workspace, both as not found', async () => {
    const { workspace, comment } = await setup();
    const stranger = await createActor('Stranger');
    expect((await react(stranger, workspace.id, comment.id, 'ok')).statusCode).toBe(404);

    const elsewhere = await createWorkspace(stranger, 'Elsewhere');
    expect((await react(stranger, elsewhere.id, comment.id, 'ok')).statusCode).toBe(404);
    expect((await react(stranger, elsewhere.id, 'not-an-id', 'ok')).statusCode).toBe(404);
  });

  test('a deleted comment takes its reactions with it', async () => {
    const { owner, member, workspace, issue, comment } = await setup();
    await react(member, workspace.id, comment.id, 'ok');
    const deleted = await request(`/workspaces/${workspace.id}/comments/${comment.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(deleted.statusCode).toBe(204);
    expect((await react(member, workspace.id, comment.id, 'ok')).statusCode).toBe(404);
    const comments = (
      await request(`/workspaces/${workspace.id}/issues/${issue.id}/comments`, { actor: owner })
    ).json().comments;
    expect(comments).toEqual([]);
  });
});
