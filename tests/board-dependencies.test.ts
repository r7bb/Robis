import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, boardDependencies } from '@robis/database';
import { eq } from 'drizzle-orm';
import {
  type Actor,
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
 * Board dependencies: a board waiting on another in the same workspace.
 * Added and removed by members, from either board, and read by guests; a
 * loop however far round is refused, as is a board from another
 * workspace; every change is in the trail; and a deleted board takes its
 * links with it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Linked = {
  id: string;
  name: string;
  archived: boolean;
  totalIssues: number;
  openIssues: number;
  health: string | null;
  lastOn: string | null;
  firstOpenOn: string | null;
};
type Dependencies = { nextOn: string | null; waitsOn: Linked[]; holdingUp: Linked[] };

async function workspace() {
  const owner = await createActor('Owner');
  const made = await createWorkspace(owner);
  return { owner, workspace: made, ws: `/workspaces/${made.id}` };
}

const depsPath = (ws: string, projectId: string) => `${ws}/projects/${projectId}/dependencies`;

const waitOn = (actor: Actor, ws: string, projectId: string, blockerId: string) =>
  request(depsPath(ws, projectId), { method: 'POST', actor, payload: { blockerId } });

const unlink = (actor: Actor, ws: string, projectId: string, otherId: string) =>
  request(`${depsPath(ws, projectId)}/${otherId}`, { method: 'DELETE', actor });

const read = async (actor: Actor, ws: string, projectId: string) =>
  (await request(depsPath(ws, projectId), { actor })).json<Dependencies>();

describe('board dependencies', () => {
  test('a board waits on another, shows on both, adding again changes nothing, and either side removes it', async () => {
    const { owner, workspace: made, ws } = await workspace();
    const web = await createProject(owner, made.id, 'Website relaunch');
    const brand = await createProject(owner, made.id, 'Brand refresh');

    const added = await waitOn(owner, ws, web.id, brand.id);
    expect(added.statusCode).toBe(201);
    expect(added.json<Dependencies>().waitsOn.map((b) => b.name)).toEqual(['Brand refresh']);
    expect((await read(owner, ws, brand.id)).holdingUp.map((b) => b.name)).toEqual([
      'Website relaunch',
    ]);

    const again = await waitOn(owner, ws, web.id, brand.id);
    expect(again.statusCode).toBe(201);
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select()
      .from(boardDependencies)
      .where(eq(boardDependencies.workspaceId, made.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      blockerProjectId: brand.id,
      blockedProjectId: web.id,
      createdBy: owner.id,
    });

    // Removed from the board waited on, not the one waiting.
    const removed = await unlink(owner, ws, brand.id, web.id);
    expect(removed.statusCode).toBe(200);
    expect(removed.json<Dependencies>().holdingUp).toEqual([]);
    expect((await read(owner, ws, web.id)).waitsOn).toEqual([]);
    // Removing it again changes nothing.
    expect((await unlink(owner, ws, web.id, brand.id)).statusCode).toBe(200);

    const trail = await ownerDb
      .select({ type: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, made.id));
    const addedRows = trail.filter((row) => row.type === 'project.dependency_added');
    const removedRows = trail.filter((row) => row.type === 'project.dependency_removed');
    // One each: adding again and removing again write nothing.
    expect(addedRows).toHaveLength(1);
    expect(removedRows).toHaveLength(1);
    expect(JSON.parse(addedRows[0]!.payload as string)).toEqual({
      blockerId: brand.id,
      blocker: 'Brand refresh',
      blocked: 'Website relaunch',
    });
    expect(JSON.parse(removedRows[0]!.payload as string)).toEqual({
      blockerId: brand.id,
      blocker: 'Brand refresh',
      blocked: 'Website relaunch',
    });
  });

  test('a board cannot wait on itself, and a loop however far round is refused', async () => {
    const { owner, workspace: made, ws } = await workspace();
    const a = await createProject(owner, made.id, 'Alpha');
    const b = await createProject(owner, made.id, 'Beta');
    const c = await createProject(owner, made.id, 'Gamma');

    const self = await waitOn(owner, ws, a.id, a.id);
    expect(self.statusCode).toBe(400);
    expect(self.json<{ error: string }>().error).toBe('self');

    expect((await waitOn(owner, ws, a.id, b.id)).statusCode).toBe(201);
    expect((await waitOn(owner, ws, b.id, c.id)).statusCode).toBe(201);
    // Beta waiting on Alpha is the short loop, Gamma on Alpha the long one.
    for (const [from, to] of [
      [b.id, a.id],
      [c.id, a.id],
    ] as const) {
      const loop = await waitOn(owner, ws, from, to);
      expect(loop.statusCode).toBe(409);
      expect(loop.json<{ error: string }>().error).toBe('dependency_loop');
    }
    // A second path that closes nothing is fine.
    expect((await waitOn(owner, ws, a.id, c.id)).statusCode).toBe(201);
    const { ownerDb } = await getHarness();
    expect(
      await ownerDb
        .select()
        .from(boardDependencies)
        .where(eq(boardDependencies.workspaceId, made.id)),
    ).toHaveLength(3);
  });

  test('a board from another workspace is not found, and nothing is kept', async () => {
    const { owner, workspace: made, ws } = await workspace();
    const ours = await createProject(owner, made.id, 'Ours');
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    const theirBoard = await createProject(stranger, theirs.id, 'Theirs');

    expect((await waitOn(owner, ws, ours.id, theirBoard.id)).statusCode).toBe(404);
    // Nor can theirs be read or changed through our workspace.
    expect((await request(depsPath(ws, theirBoard.id), { actor: owner })).statusCode).toBe(404);
    expect(
      (await waitOn(stranger, `/workspaces/${theirs.id}`, theirBoard.id, ours.id)).statusCode,
    ).toBe(404);
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(boardDependencies)).toEqual([]);
  });

  test('a guest reads the links but may not add or remove them', async () => {
    const { owner, workspace: made, ws } = await workspace();
    const web = await createProject(owner, made.id, 'Web');
    const brand = await createProject(owner, made.id, 'Brand');
    await waitOn(owner, ws, web.id, brand.id);
    const guest = await createActor('Guest');
    await addMember(owner, made.id, guest, 'GUEST');

    expect((await read(guest, ws, web.id)).waitsOn.map((b) => b.id)).toEqual([brand.id]);
    expect((await waitOn(guest, ws, brand.id, web.id)).statusCode).toBe(403);
    expect((await unlink(guest, ws, web.id, brand.id)).statusCode).toBe(403);
    expect((await read(owner, ws, web.id)).waitsOn).toHaveLength(1);
  });

  test('deleting a board takes its links with it', async () => {
    const { owner, workspace: made, ws } = await workspace();
    const web = await createProject(owner, made.id, 'Web');
    const brand = await createProject(owner, made.id, 'Brand');
    const app = await createProject(owner, made.id, 'App');
    await waitOn(owner, ws, web.id, brand.id);
    await waitOn(owner, ws, brand.id, app.id);

    expect(
      (await request(`${ws}/projects/${brand.id}`, { method: 'DELETE', actor: owner })).statusCode,
    ).toBe(204);
    expect((await read(owner, ws, web.id)).waitsOn).toEqual([]);
    expect((await read(owner, ws, app.id)).holdingUp).toEqual([]);
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(boardDependencies)).toEqual([]);
  });

  test('each board comes with its open issues, health, milestone days and whether it is archived', async () => {
    const { owner, workspace: made, ws } = await workspace();
    const web = await createProject(owner, made.id, 'Web');
    const brand = await createProject(owner, made.id, 'Brand');

    // Web heads for a milestone on 1 February; Brand means to finish on 1 March.
    await request(`${ws}/projects/${web.id}/milestones`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Launch', targetOn: '2999-02-01' },
    });
    const later = await request(`${ws}/projects/${brand.id}/milestones`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Guidelines', targetOn: '2999-03-01' },
    });
    const milestoneId = later.json<{ milestone: { id: string } }>().milestone.id;
    const filed = await request(`${ws}/projects/${brand.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'New logo' },
    });
    const issueId = filed.json<{ issue: { id: string } }>().issue.id;
    await request(`${ws}/issues/${issueId}`, {
      method: 'PATCH',
      actor: owner,
      payload: { milestoneId },
    });
    await request(`${ws}/projects/${brand.id}/updates`, {
      method: 'POST',
      actor: owner,
      payload: { health: 'off_track', body: 'The agency is late' },
    });
    await waitOn(owner, ws, web.id, brand.id);

    const deps = await read(owner, ws, web.id);
    expect(deps.nextOn).toBe('2999-02-01');
    expect(deps.waitsOn[0]).toMatchObject({
      name: 'Brand',
      archived: false,
      totalIssues: 1,
      openIssues: 1,
      health: 'off_track',
      lastOn: '2999-03-01',
      firstOpenOn: '2999-03-01',
    });

    // An archived board stays linked and says so.
    await request(`${ws}/projects/${brand.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { archived: true },
    });
    expect((await read(owner, ws, web.id)).waitsOn[0]).toMatchObject({ archived: true });
  });

  test('an initiative marks a board waiting on one not finished', async () => {
    const { owner, workspace: made, ws } = await workspace();
    const web = await createProject(owner, made.id, 'Web');
    const brand = await createProject(owner, made.id, 'Brand');
    await request(`${ws}/projects/${brand.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Open work' },
    });
    await waitOn(owner, ws, web.id, brand.id);
    const started = await request(`${ws}/initiatives`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Relaunch' },
    });
    const initiativeId = started.json<{ initiative: { id: string } }>().initiative.id;
    await request(`${ws}/initiatives/${initiativeId}/projects`, {
      method: 'POST',
      actor: owner,
      payload: { projectId: web.id },
    });

    const detail = (await request(`${ws}/initiatives/${initiativeId}`, { actor: owner })).json<{
      projects: { id: string; waitsOn: { id: string; name: string }[] }[];
    }>();
    expect(detail.projects[0]?.waitsOn).toEqual([{ id: brand.id, name: 'Brand' }]);

    // Archived, Brand no longer holds it up.
    await request(`${ws}/projects/${brand.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { archived: true },
    });
    const after = (await request(`${ws}/initiatives/${initiativeId}`, { actor: owner })).json<{
      projects: { waitsOn: unknown[] }[];
    }>();
    expect(after.projects[0]?.waitsOn).toEqual([]);
  });
});
