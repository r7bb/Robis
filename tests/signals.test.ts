import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents } from '@robis/database';
import { eq } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  pairsCalls,
  request,
  resetDatabase,
  setPairs,
} from './harness.ts';

/**
 * Signals: customer requests grouped into themes. With the ML service off
 * the titles' words decide; with it on, its pairs do. One board's alone on
 * asking, nothing from another workspace, and a theme gathered onto an
 * issue, new or already there, lists every customer and relates its issues.
 */

beforeEach(async () => {
  await resetDatabase();
  setPairs(null);
});
afterAll(closeHarness);

type Theme = {
  label: string;
  requests: number;
  customers: number;
  customerNames: string[];
  rising: boolean;
  recent: number;
  previous: number;
  issueCount: number;
  issues: { id: string; title: string; requests: number }[];
};
type Signals = {
  themes: Theme[];
  similarity: { by: string; threshold: number };
  considered: number;
  total: number;
};
type Gathered = {
  issue: { id: string; key: string; title: string; projectId: string };
  customersAdded: number;
  customersSkipped: number;
  related: number;
  relatedSkipped: number;
};

async function workspaceWithBoard() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const file = async (title: string, projectId = project.id) => {
    const made = await request(`${ws}/projects/${projectId}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title },
    });
    return made.json().issue as { id: string };
  };
  const ask = async (issueId: string, name: string, note?: string) => {
    const made = await request(`${ws}/issues/${issueId}/customer-requests`, {
      method: 'POST',
      actor: owner,
      payload: note ? { name, note } : { name },
    });
    expect(made.statusCode).toBe(201);
  };
  return { owner, workspace, project, ws, file, ask };
}

const signalsOf = async (actor: Actor, ws: string, query = '') => {
  const response = await request(`${ws}/signals${query}`, { actor });
  expect(response.statusCode).toBe(200);
  return response.json<Signals>();
};

const relatedOf = async (actor: Actor, ws: string, issueId: string) =>
  (await request(`${ws}/issues/${issueId}/related`, { actor })).json<{
    related: { id: string }[];
  }>().related;

const customersOn = async (actor: Actor, ws: string, issueId: string) =>
  (await request(`${ws}/issues/${issueId}/customer-requests`, { actor })).json<{
    requests: { name: string; note: string | null }[];
  }>().requests;

describe('signals', () => {
  test('groups requests by their titles’ words when the service is off', async () => {
    const { owner, ws, file, ask } = await workspaceWithBoard();
    const first = await file('CSV export times out on large boards');
    const second = await file('Exporting to CSV times out for big boards');
    const alone = await file('Dark mode');
    await ask(first.id, 'Acme');
    await ask(first.id, 'Globex');
    await ask(second.id, 'Acme');
    await ask(alone.id, 'Initech');

    const answer = await signalsOf(owner, ws);

    expect(answer.similarity).toEqual({ by: 'words', threshold: 0.45 });
    expect(answer.considered).toBe(4);
    expect(answer.total).toBe(4);
    // Dark mode has one request: not yet a pattern.
    expect(answer.themes).toHaveLength(1);
    const [theme] = answer.themes;
    expect(theme).toMatchObject({
      requests: 3,
      customers: 2,
      issueCount: 2,
      recent: 3,
      previous: 0,
      rising: true,
    });
    expect([...theme!.customerNames].sort()).toEqual(['Acme', 'Globex']);
    expect(theme!.issues.map((issue) => issue.id).sort()).toEqual([first.id, second.id].sort());
    expect(theme!.issues.find((issue) => issue.id === first.id)!.requests).toBe(2);
    // Alike to nothing else, the service was asked first and was off.
    expect(pairsCalls).toHaveLength(1);
  });

  test('uses the service’s pairs when it answers', async () => {
    const { owner, ws, file, ask } = await workspaceWithBoard();
    const one = await file('Invoices show the wrong currency');
    const two = await file('Billing amounts in dollars for euro customers');
    await ask(one.id, 'Acme');
    await ask(two.id, 'Globex');
    setPairs({ pairs: [{ a: 0, b: 1, score: 0.8 }], threshold: 0.55, model: 'embeddings' });

    const answer = await signalsOf(owner, ws);

    expect(answer.similarity).toEqual({ by: 'embeddings', threshold: 0.55 });
    expect(answer.themes).toHaveLength(1);
    expect(answer.themes[0]).toMatchObject({ requests: 2, customers: 2, issueCount: 2 });
    expect(pairsCalls).toHaveLength(1);
    expect([...pairsCalls[0]!].sort()).toEqual([
      'Billing amounts in dollars for euro customers',
      'Invoices show the wrong currency',
    ]);
  });

  test('one board alone on asking, and nothing from another workspace', async () => {
    const { owner, workspace, ws, file, ask } = await workspaceWithBoard();
    const other = await createProject(owner, workspace.id, 'Mobile');
    const here = await file('Dark mode');
    const there = await file('Dark mode', other.id);
    await ask(here.id, 'Acme');
    await ask(here.id, 'Globex');
    await ask(there.id, 'Initech');
    await ask(there.id, 'Umbrella');

    const elsewhere = await workspaceWithBoard();
    const theirs = await elsewhere.file('Dark mode');
    await elsewhere.ask(theirs.id, 'Hooli');
    await elsewhere.ask(theirs.id, 'Pied Piper');

    const all = await signalsOf(owner, ws);
    expect(all.themes).toHaveLength(1);
    expect(all.themes[0]).toMatchObject({ requests: 4, customers: 4, issueCount: 2 });

    const mobile = await signalsOf(owner, ws, `?projectId=${other.id}`);
    expect(mobile.total).toBe(2);
    expect(mobile.themes[0]!.issues.map((issue) => issue.id)).toEqual([there.id]);
  });

  test('a theme gathered onto an issue lists its customers and relates its issues, once', async () => {
    const { owner, ws, file, ask } = await workspaceWithBoard();
    const first = await file('Dark mode');
    const second = await file('Dark mode on phones');
    const target = await file('Night theme');
    await ask(first.id, 'Acme', 'Their night shift asks');
    await ask(second.id, 'Globex');
    await ask(target.id, 'Acme');

    const before = await signalsOf(owner, ws);
    expect(before.themes.map((theme) => theme.requests)).toEqual([2]);

    const linked = await request(`${ws}/signals/link`, {
      method: 'POST',
      actor: owner,
      payload: { issueId: target.id, issueIds: [first.id, second.id, target.id] },
    });

    expect(linked.statusCode).toBe(200);
    expect(linked.json<Gathered>()).toMatchObject({
      issue: { id: target.id, title: 'Night theme' },
      customersAdded: 1,
      customersSkipped: 0,
      related: 2,
      relatedSkipped: 0,
    });
    const listed = await customersOn(owner, ws, target.id);
    expect(listed.map((row) => row.name)).toEqual(['Acme', 'Globex']);
    const related = await relatedOf(owner, ws, target.id);
    expect(related.map((row) => row.id).sort()).toEqual([first.id, second.id].sort());
    // The copies on the target count once: the theme is as busy as it was.
    const after = await signalsOf(owner, ws);
    expect(after.themes.map((theme) => [theme.requests, theme.customers])).toEqual([[2, 2]]);

    const { db } = await getHarness();
    const trail = await db
      .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.entityId, target.id));
    const types = trail.map((row) => row.eventType);
    expect(types.filter((type) => type === 'issue.related_added')).toHaveLength(2);
    const added = trail.filter((row) => row.eventType === 'issue.customer_request_added');
    expect(added.map((row) => JSON.parse(row.payload as string).name).sort()).toEqual([
      'Acme',
      'Globex',
    ]);

    const again = await request(`${ws}/signals/link`, {
      method: 'POST',
      actor: owner,
      payload: { issueId: target.id, issueIds: [first.id, second.id] },
    });
    expect(again.json<Gathered>()).toMatchObject({ customersAdded: 0, related: 0 });
  });

  test('a theme makes one new issue, with every customer and its note', async () => {
    const { owner, project, ws, file, ask } = await workspaceWithBoard();
    const first = await file('Dark mode');
    const second = await file('Dark mode please');
    await ask(first.id, 'Acme', 'Asked twice on calls');
    await ask(second.id, 'Globex');

    const made = await request(`${ws}/signals/issue`, {
      method: 'POST',
      actor: owner,
      payload: { projectId: project.id, title: 'Dark mode', issueIds: [first.id, second.id] },
    });

    expect(made.statusCode).toBe(201);
    const body = made.json<Gathered>();
    expect(body).toMatchObject({
      issue: { title: 'Dark mode', projectId: project.id },
      customersAdded: 2,
      related: 2,
    });
    const listed = await customersOn(owner, ws, body.issue.id);
    expect(listed).toEqual([
      expect.objectContaining({ name: 'Acme', note: 'Asked twice on calls' }),
      expect.objectContaining({ name: 'Globex', note: null }),
    ]);
  });

  test('a guest may look but not gather, and issues of another workspace are passed over', async () => {
    const { owner, workspace, ws, file, ask } = await workspaceWithBoard();
    const mine = await file('Dark mode');
    await ask(mine.id, 'Acme');
    const target = await file('Night theme');
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');

    expect((await request(`${ws}/signals`, { actor: guest })).statusCode).toBe(200);
    const refused = await request(`${ws}/signals/link`, {
      method: 'POST',
      actor: guest,
      payload: { issueId: target.id, issueIds: [mine.id] },
    });
    expect(refused.statusCode).toBe(403);

    const elsewhere = await workspaceWithBoard();
    const theirs = await elsewhere.file('Dark mode');
    await elsewhere.ask(theirs.id, 'Hooli');
    const linked = await request(`${ws}/signals/link`, {
      method: 'POST',
      actor: owner,
      payload: { issueId: target.id, issueIds: [theirs.id, mine.id] },
    });
    expect(linked.json<Gathered>()).toMatchObject({ customersAdded: 1, related: 1 });
    expect((await customersOn(owner, ws, target.id)).map((row) => row.name)).toEqual(['Acme']);

    const foreignTarget = await request(`${ws}/signals/link`, {
      method: 'POST',
      actor: owner,
      payload: { issueId: theirs.id, issueIds: [mine.id] },
    });
    expect(foreignTarget.statusCode).toBe(404);
  });
});
