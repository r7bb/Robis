import { expect } from 'bun:test';
import { signVoterPass } from '@robis/api/idea-votes';
import { ideaPages } from '@robis/database';
import { eq } from 'drizzle-orm';
import {
  type Actor,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  request,
} from './harness.ts';

/** Helpers the feedback page suites share: a board with triage on, its page, and its ideas. */

export type AdminPage = { enabled: boolean; path: string };
export type TeamIdea = {
  id: string;
  title: string;
  details: string;
  email: string | null;
  hasEmail: boolean;
  state: string;
  votes: number;
  votesLastDay: number;
  issue: { id: string; key: string; status: string } | null;
  shipped: boolean;
  createdAt: string;
};
export type PublicIdea = { id: string; title: string; votes: number; shipped: boolean };

/** Long enough ago that a person could have filled the form in. */
export const longAgo = () => Date.now() - 60_000;

export async function board(name = 'Acme') {
  const owner = await createActor(`${name} owner`);
  const workspace = await createWorkspace(owner, name);
  const project = await createProject(owner, workspace.id, 'Support');
  const ws = `/workspaces/${workspace.id}`;
  const base = `${ws}/projects/${project.id}`;
  const on = await request(base, {
    method: 'PATCH',
    actor: owner,
    payload: { triageEnabled: true },
  });
  expect(on.statusCode).toBe(200);
  return { owner, workspace, project, ws, base };
}

export async function turnOn(owner: Actor, base: string) {
  const on = await request(`${base}/feedback-page/enable`, {
    method: 'POST',
    actor: owner,
    payload: {},
  });
  expect(on.statusCode).toBe(200);
  const page = on.json<{ page: AdminPage }>().page;
  return page.path.replace(/^\/f\//, '');
}

export const readPage = (token: string) => request(`/public/feedback/${token}`);

export const post = (token: string, payload: Record<string, unknown>) =>
  request(`/public/feedback/${token}/ideas`, { method: 'POST', payload });

export const vote = (token: string, ideaId: string, payload: { pass: string; vote: boolean }) =>
  request(`/public/feedback/${token}/ideas/${ideaId}/vote`, { method: 'POST', payload });

export const askForPass = (token: string, payload: { previous?: string } = {}) =>
  request(`/public/feedback/${token}/voter-pass`, { method: 'POST', payload });

/**
 * A pass the page gave a minute ago, for the voter named by `letter`: as
 * the API signs one, so a suite need not wait out its first few seconds.
 */
export async function voterPass(token: string, letter: string) {
  const { ownerDb } = await getHarness();
  const [page] = await ownerDb
    .select({ id: ideaPages.id, voteSalt: ideaPages.voteSalt })
    .from(ideaPages)
    .where(eq(ideaPages.token, token));
  expect(page).toBeDefined();
  return signVoterPass(page!, letter.repeat(22), Date.now() - 60_000);
}

export async function teamPage(actor: Actor, base: string, cursor?: string) {
  const list = await request(`${base}/feedback-ideas${cursor ? `?cursor=${cursor}` : ''}`, {
    actor,
  });
  expect(list.statusCode).toBe(200);
  return list.json<{ ideas: TeamIdea[]; nextCursor: string | null }>();
}

export async function teamIdeas(actor: Actor, base: string) {
  return (await teamPage(actor, base)).ideas;
}

export const change = (
  actor: Actor,
  base: string,
  ideaId: string,
  payload: Record<string, unknown>,
) => request(`${base}/feedback-ideas/${ideaId}`, { method: 'PATCH', actor, payload });

/** A page with one idea posted and shown on it. */
export async function shownIdea() {
  const setUp = await board();
  const token = await turnOn(setUp.owner, setUp.base);
  expect((await post(token, { title: 'Dark mode', startedAt: longAgo() })).statusCode).toBe(201);
  const [idea] = await teamIdeas(setUp.owner, setUp.base);
  expect((await change(setUp.owner, setUp.base, idea!.id, { state: 'public' })).statusCode).toBe(
    200,
  );
  return { ...setUp, token, idea: idea! };
}
