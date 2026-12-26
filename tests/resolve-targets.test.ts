import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { issues } from '@robis/database';
import { eq } from 'drizzle-orm';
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
 * Resolve targets: an admin sets hours per priority, everyone reads them on
 * the workspace, and an issue's clock restarts only when its priority does.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const LONG_AGO = new Date('2026-01-01T00:00:00Z');

async function team() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  return { owner, workspace, project, ws };
}

const since = async (id: string) => {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .select({ at: issues.prioritySince })
    .from(issues)
    .where(eq(issues.id, id));
  return row?.at;
};

describe('resolve targets', () => {
  test('an admin sets them, a member reads them and may not change them', async () => {
    const { owner, workspace, ws } = await team();
    const set = await request(`${ws}/resolve-targets`, {
      method: 'PUT',
      actor: owner,
      payload: { targets: { URGENT: 4, LOW: 720 } },
    });
    expect(set.statusCode).toBe(200);
    expect(set.json().resolveTargets).toEqual({ URGENT: 4, LOW: 720 });

    const member = await createActor('Member');
    await addMember(owner, workspace.id, member, 'MEMBER');
    const read = await request(ws, { actor: member });
    expect(read.json().workspace.resolveTargets).toEqual({ URGENT: 4, LOW: 720 });
    const refused = await request(`${ws}/resolve-targets`, {
      method: 'PUT',
      actor: member,
      payload: { targets: {} },
    });
    expect(refused.statusCode).toBe(403);
  });

  test('hours must be whole and within ninety days; none at all clears them', async () => {
    const { owner, ws } = await team();
    for (const bad of [{ URGENT: 0 }, { HIGH: 2.5 }, { MEDIUM: 24 * 91 }]) {
      const refused = await request(`${ws}/resolve-targets`, {
        method: 'PUT',
        actor: owner,
        payload: { targets: bad },
      });
      expect(refused.statusCode).toBe(400);
    }
    const cleared = await request(`${ws}/resolve-targets`, {
      method: 'PUT',
      actor: owner,
      payload: { targets: {} },
    });
    expect(cleared.json().resolveTargets).toEqual({});
  });

  test('the clock restarts when the priority changes, and only then', async () => {
    const { owner, project, ws } = await team();
    const made = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Checkout times out', priority: 'HIGH' },
    });
    const id = made.json().issue.id as string;
    expect(made.json().issue.prioritySince).toBeTruthy();

    const { ownerDb } = await getHarness();
    await ownerDb.update(issues).set({ prioritySince: LONG_AGO }).where(eq(issues.id, id));
    expect((await since(id))?.toISOString()).toBe(LONG_AGO.toISOString());

    await request(`${ws}/issues/${id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { title: 'Checkout times out on mobile' },
    });
    expect((await since(id))?.toISOString()).toBe(LONG_AGO.toISOString());

    await request(`${ws}/issues/${id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { priority: 'URGENT' },
    });
    expect((await since(id))?.getTime()).toBeGreaterThan(LONG_AGO.getTime());

    const board = await request(`${ws}/projects/${project.id}/issues`, { actor: owner });
    const card = board.json().issues.find((row: { id: string }) => row.id === id);
    expect(new Date(card.prioritySince).getTime()).toBeGreaterThan(LONG_AGO.getTime());
  });
});
