import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents } from '@robis/database';
import { and, eq } from 'drizzle-orm';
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
 * A board's own response times: it follows the workspace's (null) until
 * someone who may change the board sets its own, which every view of the
 * board carries; null follows the workspace's again. Audited with the
 * board's other settings; out of reach of anyone who may not change it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id, 'Web');
  const ws = `/workspaces/${workspace.id}`;
  const settings = (actor: Actor, body: Record<string, unknown>) =>
    request(`${ws}/projects/${project.id}`, { method: 'PATCH', actor, payload: body });
  const listed = async (actor: Actor) =>
    (
      (await request(`${ws}/projects`, { actor })).json().projects as {
        id: string;
        resolveTargets: unknown;
      }[]
    ).find((p) => p.id === project.id)?.resolveTargets;
  return { owner, workspace, project, ws, settings, listed };
}

describe('a board’s response times', () => {
  test('null until set, then its own on every view, then null again', async () => {
    const { owner, project, ws, settings, listed } = await board();
    const shown = (await request(`${ws}/projects/${project.id}`, { actor: owner })).json();
    expect(shown.project.resolveTargets).toBe(null);
    expect(await listed(owner)).toBe(null);

    const set = await settings(owner, { resolveTargets: { URGENT: 8, LOW: 720 } });
    expect(set.statusCode).toBe(200);
    expect(set.json().project.resolveTargets).toEqual({ URGENT: 8, LOW: 720 });
    expect(await listed(owner)).toEqual({ URGENT: 8, LOW: 720 });
    const again = (await request(`${ws}/projects/${project.id}`, { actor: owner })).json();
    expect(again.project.resolveTargets).toEqual({ URGENT: 8, LOW: 720 });

    // An empty set is a board with no targets at all, not one following the workspace.
    expect((await settings(owner, { resolveTargets: {} })).json().project.resolveTargets).toEqual(
      {},
    );

    const back = await settings(owner, { resolveTargets: null });
    expect(back.statusCode).toBe(200);
    expect(back.json().project.resolveTargets).toBe(null);
    expect(await listed(owner)).toBe(null);
  });

  test('the workspace’s own targets are left as they were', async () => {
    const { owner, ws, settings } = await board();
    await request(`${ws}/resolve-targets`, {
      method: 'PUT',
      actor: owner,
      payload: { targets: { HIGH: 24 } },
    });
    await settings(owner, { resolveTargets: { URGENT: 4 } });
    const workspace = (await request(ws, { actor: owner })).json().workspace;
    expect(workspace.resolveTargets).toEqual({ HIGH: 24 });
  });

  test('whole hours within ninety days only', async () => {
    const { owner, settings, listed } = await board();
    for (const bad of [{ URGENT: 0 }, { HIGH: 2.5 }, { MEDIUM: 24 * 91 }, [4], 'URGENT']) {
      expect((await settings(owner, { resolveTargets: bad })).statusCode).toBe(400);
    }
    expect(await listed(owner)).toBe(null);
  });

  test('recorded with the board’s other changes', async () => {
    const { owner, workspace, settings } = await board();
    await settings(owner, { resolveTargets: { URGENT: 4 } });
    const { ownerDb } = await getHarness();
    const events = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.eventType, 'project.updated'),
        ),
      );
    expect(events.map((e) => JSON.parse(e.payload).fields)).toContainEqual(['resolveTargets']);
  });

  test('a guest may not set them, nor anyone outside the workspace', async () => {
    const { owner, workspace, settings, listed } = await board();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await settings(guest, { resolveTargets: { URGENT: 4 } })).statusCode).toBe(403);
    const stranger = await createActor('Stranger');
    await createWorkspace(stranger, 'Elsewhere');
    expect((await settings(stranger, { resolveTargets: { URGENT: 4 } })).statusCode).toBe(404);
    expect(await listed(owner)).toBe(null);
  });
});
