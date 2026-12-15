import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents } from '@robis/database';
import { and, eq } from 'drizzle-orm';
import {
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Editing a label: its name, its colour and a line on what it is for, the
 * line shown wherever the label is. The same people who make labels change
 * them; every change is in the audit trail.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Label = {
  id: string;
  name: string;
  colour: string;
  description: string | null;
  issues?: number;
};

async function setUp() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const base = `/workspaces/${workspace.id}`;
  const made = await request(`${base}/labels`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Infra', colour: 'sky', description: 'Servers, deploys and the database' },
  });
  const label = made.json().label as Label;
  const edit = (payload: Record<string, unknown>, actor = owner, id = label.id) =>
    request(`${base}/labels/${id}`, { method: 'PATCH', actor, payload });
  const list = async () =>
    (await request(`${base}/labels`, { actor: owner })).json().labels as Label[];
  return { owner, workspace, base, made, label, edit, list };
}

describe('a label’s description', () => {
  test('is kept when the label is made, and listed with it', async () => {
    const { made, list } = await setUp();
    expect(made.statusCode).toBe(201);
    expect(made.json().label.description).toBe('Servers, deploys and the database');
    expect((await list())[0]!.description).toBe('Servers, deploys and the database');
  });

  test('is optional, and blank means none', async () => {
    const { owner, base, edit } = await setUp();
    const plain = await request(`${base}/labels`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Bug', colour: 'rose' },
    });
    expect(plain.json().label.description).toBeNull();
    const cleared = await edit({ description: '   ' });
    expect(cleared.json().label.description).toBeNull();
  });

  test('has a length limit', async () => {
    const { edit } = await setUp();
    expect((await edit({ description: 'x'.repeat(201) })).statusCode).toBe(400);
  });
});

describe('editing a label', () => {
  test('renames, recolours and redescribes it, and the trail says what changed', async () => {
    const { workspace, label, edit, list } = await setUp();
    const answer = await edit({
      name: 'Platform',
      colour: 'violet',
      description: 'Anything the product runs on',
    });
    expect(answer.statusCode).toBe(200);
    expect(answer.json().label).toMatchObject({
      id: label.id,
      name: 'Platform',
      colour: 'violet',
      description: 'Anything the product runs on',
    });
    expect((await list()).map((l) => l.name)).toEqual(['Platform']);

    const { ownerDb } = await getHarness();
    const [entry] = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.workspaceId, workspace.id), eq(auditEvents.eventType, 'label.updated')),
      );
    expect(JSON.parse(entry!.payload)).toMatchObject({
      name: 'Platform',
      from: 'Infra',
      changed: ['colour', 'description', 'name'],
    });
  });

  test('changing only one thing leaves the rest', async () => {
    const { edit } = await setUp();
    const answer = await edit({ colour: 'amber' });
    expect(answer.json().label).toMatchObject({
      name: 'Infra',
      colour: 'amber',
      description: 'Servers, deploys and the database',
    });
  });

  test('a name another label has, in any case, is refused', async () => {
    const { owner, base, edit } = await setUp();
    await request(`${base}/labels`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Bug', colour: 'rose' },
    });
    const clash = await edit({ name: 'BUG' });
    expect(clash.statusCode).toBe(409);
    expect(clash.json().error).toBe('label_exists');
  });

  test('a guest may not, and another workspace’s label is not found', async () => {
    const { owner, workspace, edit } = await setUp();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await edit({ name: 'Mine now' }, guest)).statusCode).toBe(403);

    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Elsewhere');
    const other = (
      await request(`/workspaces/${theirs.id}/labels`, {
        method: 'POST',
        actor: stranger,
        payload: { name: 'Theirs', colour: 'sky' },
      })
    ).json().label as Label;
    expect((await edit({ name: 'Taken' }, owner, other.id)).statusCode).toBe(404);
    expect((await edit({ name: 'Taken' }, owner, 'not-a-uuid')).statusCode).toBe(404);
  });

  test('asking to change nothing is refused', async () => {
    const { edit } = await setUp();
    expect((await edit({})).statusCode).toBe(400);
  });
});

describe('hidden marks in a label', () => {
  test('a name of nothing but hidden marks is refused', async () => {
    const { owner, base } = await setUp();
    const blank = await request(`${base}/labels`, {
      method: 'POST',
      actor: owner,
      payload: { name: '​​', colour: 'sky' },
    });
    expect(blank.statusCode).toBe(400);
  });

  test('marks that turn text around come out of the name and the description', async () => {
    const { edit } = await setUp();
    const answer = await edit({ name: 'Bug‮', description: '⁦Broken⁩ things' });
    expect(answer.json().label).toMatchObject({ name: 'Bug', description: 'Broken things' });
  });
});

describe('how much a label is used', () => {
  test('each label in the list says how many issues carry it', async () => {
    const { owner, workspace, base, label, list } = await setUp();
    const project = await createProject(owner, workspace.id);
    const file = async (title: string) =>
      (
        await request(`${base}/projects/${project.id}/issues`, {
          method: 'POST',
          actor: owner,
          payload: { title },
        })
      ).json().issue as { id: string };
    for (const title of ['One', 'Two']) {
      const issue = await file(title);
      await request(`${base}/issues/${issue.id}/labels`, {
        method: 'PUT',
        actor: owner,
        payload: { labelIds: [label.id] },
      });
    }
    await request(`${base}/labels`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Unused', colour: 'slate' },
    });

    const counts = Object.fromEntries((await list()).map((l) => [l.name, l.issues]));
    expect(counts).toEqual({ Infra: 2, Unused: 0 });
  });
});
