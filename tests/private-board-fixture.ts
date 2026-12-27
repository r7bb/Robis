import { expect } from 'bun:test';
import {
  type Actor,
  addMember,
  createActor,
  createProject,
  createWorkspace,
  request,
} from './harness.ts';

/**
 * A workspace with one private board and one public one, for the private
 * board tests: the board's own people (its maker, a member added to it, a
 * guest added to it and an agent added to it) and those who are not on it
 * (an admin, a member, a guest and an agent). The private board holds an
 * issue whose title, key and comment appear nowhere else, so a response
 * that leaks any of them is caught by looking for those words.
 */

/** Words planted on the private board, found in no other test data. */
export const SECRET_TITLE = 'Plover zephyr quince';
export const SECRET_COMMENT = 'Marmoset obsidian lantern';
export const SECRET_BOARD = 'Hush Board';
export const SECRET_KEY = 'HUSH';

export type TestAgent = { id: string; secret: string };

/** A request carrying an agent's token, as the MCP server sends it. */
export const bearer = (agent: TestAgent) => ({ authorization: `Bearer ${agent.secret}` });

async function makeAgent(admin: Actor, workspaceId: string, name: string): Promise<TestAgent> {
  const response = await request(`/workspaces/${workspaceId}/agents`, {
    method: 'POST',
    actor: admin,
    payload: { name, role: 'MEMBER' },
  });
  if (response.statusCode !== 201) {
    throw new Error(`agent: ${response.statusCode} ${response.body}`);
  }
  const { agent, token } = response.json();
  return { id: agent.id, secret: token.secret };
}

async function addToBoard(by: Actor, workspaceId: string, projectId: string, userId: string) {
  const response = await request(`/workspaces/${workspaceId}/projects/${projectId}/people`, {
    method: 'POST',
    actor: by,
    payload: { userId },
  });
  if (response.statusCode !== 200) {
    throw new Error(`add to board: ${response.statusCode} ${response.body}`);
  }
}

export async function privateBoardWorld() {
  const owner = await createActor('Board Maker');
  const workspace = await createWorkspace(owner);
  // One at a time, as sign-ups from one address are limited.
  const admin = await createActor('Admin Outside');
  const member = await createActor('Member Outside');
  const guest = await createActor('Guest Outside');
  const insider = await createActor('Member Inside');
  const insideGuest = await createActor('Guest Inside');
  await addMember(owner, workspace.id, admin, 'ADMIN');
  await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  await addMember(owner, workspace.id, insider, 'MEMBER');
  await addMember(owner, workspace.id, insideGuest, 'GUEST');
  const agent = await makeAgent(owner, workspace.id, 'Outside bot');
  const insideAgent = await makeAgent(owner, workspace.id, 'Inside bot');

  const made = await request(`/workspaces/${workspace.id}/projects`, {
    method: 'POST',
    actor: owner,
    payload: { name: SECRET_BOARD, key: SECRET_KEY, private: true },
  });
  if (made.statusCode !== 201) throw new Error(`board: ${made.statusCode} ${made.body}`);
  const board = made.json().project as { id: string; key: string };
  for (const id of [insider.id, insideGuest.id, insideAgent.id]) {
    await addToBoard(owner, workspace.id, board.id, id);
  }

  const filed = await request(`/workspaces/${workspace.id}/projects/${board.id}/issues`, {
    method: 'POST',
    actor: owner,
    payload: { title: SECRET_TITLE, description: `${SECRET_TITLE} described` },
  });
  if (filed.statusCode !== 201) throw new Error(`issue: ${filed.statusCode} ${filed.body}`);
  const issue = filed.json().issue as { id: string; number: number };
  const said = await request(`/workspaces/${workspace.id}/issues/${issue.id}/comments`, {
    method: 'POST',
    actor: owner,
    payload: { body: SECRET_COMMENT },
  });
  if (said.statusCode !== 201) throw new Error(`comment: ${said.statusCode} ${said.body}`);
  const comment = said.json().comment as { id: string };

  const open = await createProject(owner, workspace.id, 'Open Board');
  const openFiled = await request(`/workspaces/${workspace.id}/projects/${open.id}/issues`, {
    method: 'POST',
    actor: owner,
    payload: { title: 'Public pelican' },
  });
  const openIssue = openFiled.json().issue as { id: string };

  return {
    workspace,
    board,
    issue,
    comment,
    open,
    openIssue,
    owner,
    /** Not on the private board. */
    outsiders: { admin, member, guest },
    agent,
    /** On the private board. */
    insiders: { insider, insideGuest },
    insideAgent,
  };
}

export type World = Awaited<ReturnType<typeof privateBoardWorld>>;

/** Everything a response could carry that would say the private board is there. */
function secretsOf(world: World): string[] {
  return [
    SECRET_TITLE,
    SECRET_COMMENT,
    SECRET_BOARD,
    `${SECRET_KEY}-`,
    world.board.id,
    world.issue.id,
    world.comment.id,
  ];
}

/** Asserts a response says nothing of the private board. */
export function expectNothingOf(world: World, body: string, where = '') {
  for (const secret of secretsOf(world)) {
    if (body.includes(secret)) {
      throw new Error(`${where}: the response names "${secret}": ${body.slice(0, 400)}`);
    }
  }
  expect(true).toBe(true);
}

/** Each way of asking as someone not on the board: cookie or token. */
export function outsiderCallers(world: World) {
  const { admin, member, guest } = world.outsiders;
  return [
    { label: 'admin', options: { actor: admin } },
    { label: 'member', options: { actor: member } },
    { label: 'guest', options: { actor: guest } },
    { label: 'agent', options: { headers: bearer(world.agent) } },
  ] as const;
}

/** Each way of asking as someone on the board. */
export function insiderCallers(world: World) {
  return [
    { label: 'maker', options: { actor: world.owner } },
    { label: 'member', options: { actor: world.insiders.insider } },
    { label: 'guest', options: { actor: world.insiders.insideGuest } },
    { label: 'agent', options: { headers: bearer(world.insideAgent) } },
  ] as const;
}
