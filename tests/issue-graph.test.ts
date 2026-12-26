import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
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

/**
 * A board's graph: the issues on it that wait or hold something up, the
 * issues on other boards they are linked to directly, and the links; only
 * ever from the workspace asked about, and readable by a guest.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Graph = {
  issues: { id: string; key: string; title: string; status: string; onBoard: boolean }[];
  links: { blockerId: string; blockedId: string }[];
  total: number;
  capped: boolean;
};

async function setUp() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const mobile = await createProject(owner, workspace.id, 'Mobile');
  const ws = `/workspaces/${workspace.id}`;
  const file = async (title: string, projectId = project.id) => {
    const made = await request(`${ws}/projects/${projectId}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title },
    });
    return made.json().issue as { id: string };
  };
  return { owner, workspace, project, mobile, ws, file };
}

const link = (actor: Actor, ws: string, issueId: string, blockerId: string) =>
  request(`${ws}/issues/${issueId}/blocked-by`, { method: 'POST', actor, payload: { blockerId } });

describe('a board’s graph', () => {
  test('linked issues on the board and the other boards’ issues they touch, with the links', async () => {
    const { owner, project, mobile, ws, file } = await setUp();
    const api = await file('Ship the API');
    const screen = await file('Ship the screen');
    await file('Linked to nothing');
    const app = await file('Ship the app', mobile.id);
    const farAway = await file('Far away', mobile.id);
    expect((await link(owner, ws, screen.id, api.id)).statusCode).toBe(201);
    expect((await link(owner, ws, app.id, api.id)).statusCode).toBe(201);
    // Neither end on this board: not part of its graph.
    expect((await link(owner, ws, farAway.id, app.id)).statusCode).toBe(201);
    await request(`${ws}/issues/${api.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status: 'DONE' },
    });

    const response = await request(`${ws}/projects/${project.id}/graph`, { actor: owner });
    expect(response.statusCode).toBe(200);
    const graph = response.json<Graph>();
    expect(graph.total).toBe(3);
    expect(graph.capped).toBe(false);
    const byId = new Map(graph.issues.map((issue) => [issue.id, issue]));
    expect(new Set(byId.keys())).toEqual(new Set([api.id, screen.id, app.id]));
    expect(byId.get(api.id)?.status).toBe('DONE');
    expect(byId.get(api.id)?.onBoard).toBe(true);
    expect(byId.get(app.id)?.onBoard).toBe(false);
    expect(byId.get(screen.id)?.key).toMatch(/^[A-Z]+-\d+$/);
    expect(graph.links).toHaveLength(2);
    expect(graph.links).toContainEqual({ blockerId: api.id, blockedId: screen.id });
    expect(graph.links).toContainEqual({ blockerId: api.id, blockedId: app.id });
  });

  test('a board with no links has an empty graph', async () => {
    const { owner, project, ws, file } = await setUp();
    await file('Alone');
    const graph = (
      await request(`${ws}/projects/${project.id}/graph`, { actor: owner })
    ).json<Graph>();
    expect(graph).toEqual({ issues: [], links: [], total: 0, capped: false });
  });

  test('another workspace’s board is not found; a stranger is kept out; a guest may look', async () => {
    const { owner, workspace, project, ws } = await setUp();
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    const theirBoard = await createProject(stranger, theirs.id);
    expect(
      (await request(`${ws}/projects/${theirBoard.id}/graph`, { actor: owner })).statusCode,
    ).toBe(404);
    expect((await request(`${ws}/projects/not-a-board/graph`, { actor: owner })).statusCode).toBe(
      404,
    );
    expect(
      (await request(`${ws}/projects/${project.id}/graph`, { actor: stranger })).statusCode,
    ).toBeGreaterThanOrEqual(403);

    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await request(`${ws}/projects/${project.id}/graph`, { actor: guest })).statusCode).toBe(
      200,
    );
  });
});
