import { expect } from 'bun:test';
import { type Board, board } from './delegations-fixture.ts';
import { type Actor, request } from './harness.ts';

/**
 * Helpers for the register of board committees tests, on the board the
 * delegations tests use: an owner, an admin, two members (Ana and Ben), a
 * guest and an agent, with organization mode on.
 */

export type { Board };
export { board };

type CommitteeBody = {
  id: string;
  name: string;
  purpose: string | null;
  chair: { userId: string; name: string } | null;
  members: { userId: string; name: string }[];
  termsDocument: { id: string; title: string } | null;
  termsReviewOn: string | null;
  reviewDue: boolean;
  mine: boolean;
};

export const create = (s: Board, actor: Actor, payload: Record<string, unknown>) =>
  request(`${s.ws}/committees`, { method: 'POST', actor, payload });

export async function created(s: Board, actor: Actor, payload: Record<string, unknown>) {
  const made = await create(s, actor, payload);
  expect(made.statusCode).toBe(201);
  return made.json().committee as CommitteeBody;
}

export const patch = (s: Board, actor: Actor, id: string, payload: unknown) =>
  request(`${s.ws}/committees/${id}`, { method: 'PATCH', actor, payload });

export const remove = (s: Board, actor: Actor, id: string) =>
  request(`${s.ws}/committees/${id}`, { method: 'DELETE', actor });

export async function register(s: Board, actor: Actor) {
  const read = await request(`${s.ws}/committees`, { actor });
  expect(read.statusCode).toBe(200);
  return read.json() as { committees: CommitteeBody[]; today: string; canManage: boolean };
}

/** A published document of the workspace, on a board when given. */
export async function makeDocument(s: Board, actor: Actor, title: string, extra: object = {}) {
  const made = await request(`${s.ws}/documents`, {
    method: 'POST',
    actor,
    payload: { title, ...extra },
  });
  expect(made.statusCode).toBe(201);
  return (made.json().document as { id: string }).id;
}
