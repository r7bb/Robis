import { expect } from 'bun:test';
import { type Actor, addMember, createActor, createWorkspace, request } from './harness.ts';

/** Helpers the direct message suites share: a workspace with them on, and talk. */

export type Role = 'OWNER' | 'ADMIN' | 'MEMBER' | 'GUEST';

/** Turn direct messages on, as the owner. */
export async function turnOnDirect(owner: Actor, workspaceId: string, enabled = true) {
  const response = await request(`/workspaces/${workspaceId}/direct-messages-enabled`, {
    method: 'PUT',
    actor: owner,
    payload: { enabled },
  });
  expect(response.statusCode).toBe(200);
}

/** An owner, a workspace with direct messages on, and two members who talk. */
export async function directWorkspace() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const sam = await createActor('Sam');
  const ana = await createActor('Ana');
  await addMember(owner, workspace.id, sam, 'MEMBER');
  await addMember(owner, workspace.id, ana, 'MEMBER');
  await turnOnDirect(owner, workspace.id);
  return { owner, workspace, sam, ana };
}

/** Start a conversation as `actor` with these people; its id. */
export async function startWith(actor: Actor, workspaceId: string, ...others: Actor[]) {
  const response = await request(`/workspaces/${workspaceId}/direct`, {
    method: 'POST',
    actor,
    payload: { userIds: others.map((other) => other.id) },
  });
  expect(response.statusCode).toBe(200);
  return response.json().conversation.id as string;
}

/** Say something in a conversation; the message as answered. */
export async function say(actor: Actor, workspaceId: string, conversationId: string, body: string) {
  const response = await request(`/workspaces/${workspaceId}/direct/${conversationId}/messages`, {
    method: 'POST',
    actor,
    payload: { body },
  });
  expect(response.statusCode).toBe(201);
  return response.json().message as { id: string; body: string };
}

/** The bodies a participant reads in a conversation, oldest first. */
export async function bodiesIn(actor: Actor, workspaceId: string, conversationId: string) {
  const response = await request(`/workspaces/${workspaceId}/direct/${conversationId}/messages`, {
    actor,
  });
  expect(response.statusCode).toBe(200);
  return (response.json().messages as { body: string }[]).map((m) => m.body).reverse();
}

/** Someone new, added to the workspace with `role`. */
export async function joined(owner: Actor, workspaceId: string, name: string, role: Role) {
  const person = await createActor(name);
  await addMember(owner, workspaceId, person, role);
  return person;
}
