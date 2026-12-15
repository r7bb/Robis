import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Not planned yet: a board filtered to the issues in no cycle, or in no
 * release, as it already can be to those with no label or no one on them.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function setUp() {
  const owner = await createActor('Planner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const file = async (title: string) =>
    (
      await request(`${ws}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title },
      })
    ).json().issue as { id: string };
  const set = (id: string, payload: Record<string, unknown>) =>
    request(`${ws}/issues/${id}`, { method: 'PATCH', actor: owner, payload });
  const titles = async (query: string) =>
    (
      (await request(`${ws}/projects/${project.id}/issues?${query}`, { actor: owner })).json()
        .issues as { title: string }[]
    )
      .map((i) => i.title)
      .sort();
  return { owner, ws, project, file, set, titles };
}

describe('issues in no cycle', () => {
  test('cycle=none lists only those planned for no cycle', async () => {
    const { owner, ws, project, file, set, titles } = await setUp();
    const cycle = (
      await request(`${ws}/projects/${project.id}/cycles`, {
        method: 'POST',
        actor: owner,
        payload: { name: 'One', startsOn: '2026-12-14', endsOn: '2026-12-27' },
      })
    ).json().cycle as { id: string };
    const planned = await file('Planned');
    await file('Not planned');
    expect((await set(planned.id, { cycleId: cycle.id })).statusCode).toBe(200);

    expect(await titles('cycleId=none')).toEqual(['Not planned']);
    expect(await titles(`cycleId=${cycle.id}`)).toEqual(['Planned']);
  });
});

describe('issues in no release', () => {
  test('releaseId=none lists only those in no release', async () => {
    const { owner, ws, file, set, titles } = await setUp();
    const release = (
      await request(`${ws}/releases`, { method: 'POST', actor: owner, payload: { name: '2.0' } })
    ).json().release as { id: string };
    const shipping = await file('Shipping');
    await file('Not shipping');
    expect((await set(shipping.id, { releaseId: release.id })).statusCode).toBe(200);

    expect(await titles('releaseId=none')).toEqual(['Not shipping']);
    expect(await titles(`releaseId=${release.id}`)).toEqual(['Shipping']);
  });

  test('anything else that is not an id is refused', async () => {
    const { ws, project, owner } = await setUp();
    const odd = await request(`${ws}/projects/${project.id}/issues?releaseId=nothing`, {
      actor: owner,
    });
    expect(odd.statusCode).toBe(400);
  });
});
