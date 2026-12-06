import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { WIP_LIMIT_MAX } from '@robis/shared';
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

async function setup() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  const project = await createProject(owner, workspace.id);
  const url = `/workspaces/${workspace.id}/projects/${project.id}`;
  return { owner, member, workspace, project, url };
}

const setLimits = (actor: Actor, url: string, wipLimits: unknown) =>
  request(url, { method: 'PATCH', actor, payload: { wipLimits } });

describe('work-in-progress limits on a board’s columns', () => {
  test('a new board has none; set, they come back on the board and in the list', async () => {
    const { owner, workspace, project, url } = await setup();
    expect(project).toMatchObject({ wipLimits: {} });

    const set = await setLimits(owner, url, { IN_PROGRESS: 3, IN_REVIEW: 2 });
    expect(set.statusCode).toBe(200);
    expect(set.json().project.wipLimits).toEqual({ IN_PROGRESS: 3, IN_REVIEW: 2 });

    const listed = (await request(`/workspaces/${workspace.id}/projects`, { actor: owner })).json()
      .projects as { id: string; wipLimits: Record<string, number> }[];
    expect(listed.find((p) => p.id === project.id)?.wipLimits).toEqual({
      IN_PROGRESS: 3,
      IN_REVIEW: 2,
    });
  });

  test('setting them again replaces them; an empty set clears every limit', async () => {
    const { owner, url } = await setup();
    await setLimits(owner, url, { IN_PROGRESS: 3 });
    expect((await setLimits(owner, url, { TODO: 10 })).json().project.wipLimits).toEqual({
      TODO: 10,
    });
    expect((await setLimits(owner, url, {})).json().project.wipLimits).toEqual({});
  });

  test('refused: not a whole number from 1, past the most, a column that is not one', async () => {
    const { owner, url } = await setup();
    for (const bad of [
      { IN_PROGRESS: 0 },
      { IN_PROGRESS: 2.5 },
      { IN_PROGRESS: WIP_LIMIT_MAX + 1 },
      { SOMEDAY: 3 },
      { IN_PROGRESS: '3' },
    ]) {
      expect((await setLimits(owner, url, bad)).statusCode).toBe(400);
    }
  });

  test('whoever may change the board sets them, a member too; a guest may not', async () => {
    const { owner, member, workspace, url } = await setup();
    expect((await setLimits(member, url, { IN_PROGRESS: 3 })).statusCode).toBe(200);
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await setLimits(guest, url, { IN_PROGRESS: 4 })).statusCode).toBe(403);
  });
});
