import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { documents, favourites } from '@robis/database';
import { FAVOURITES_MAX } from '@robis/shared';
import { eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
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
 * Favourites: boards, documents and saved views a person keeps in their
 * sidebar, in their own order. Each person's own; keeping one twice is
 * once; at most FAVOURITES_MAX in a workspace; one whose target is deleted,
 * or is not this workspace's, is not listed; another workspace's target is
 * a 404; a deleted account takes its favourites with it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Favourite = {
  id: string;
  kind: 'project' | 'document' | 'view';
  targetId: string;
  name: string;
  position: number;
  documentKind: string | null;
  view: { projectId: string; projectName: string; filter: object; layout: object } | null;
};

async function setup() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const workspace = await createWorkspace(owner, 'Studio');
  await addMember(owner, workspace.id, member, 'MEMBER');
  const project = await createProject(owner, workspace.id, 'Site');
  const ws = `/workspaces/${workspace.id}`;
  const doc = (
    await request(`${ws}/documents`, { method: 'POST', actor: owner, payload: { title: 'Plan' } })
  ).json().document as { id: string };
  const view = (
    await request(`${ws}/projects/${project.id}/views`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Urgent', filter: { priority: 'URGENT' } },
    })
  ).json().view as { id: string };
  return { owner, member, workspace, project, ws, doc, view };
}

const keep = (actor: Actor, ws: string, kind: string, targetId: string, on = true) =>
  request(`${ws}/favourites/${kind}/${targetId}`, { method: on ? 'PUT' : 'DELETE', actor });

const listOf = async (actor: Actor, ws: string) => {
  const answer = await request(`${ws}/favourites`, { actor });
  expect(answer.statusCode).toBe(200);
  return answer.json<{ favourites: Favourite[] }>().favourites;
};

const reorder = (actor: Actor, ws: string, favouriteIds: string[]) =>
  request(`${ws}/favourites/order`, { method: 'PUT', actor, payload: { favouriteIds } });

describe('favourites', () => {
  test('a board, a document and a saved view, listed in the order kept, with what opens each', async () => {
    const { member, project, ws, doc, view } = await setup();
    expect((await keep(member, ws, 'project', project.id)).statusCode).toBe(204);
    expect((await keep(member, ws, 'document', doc.id)).statusCode).toBe(204);
    expect((await keep(member, ws, 'view', view.id)).statusCode).toBe(204);
    const list = await listOf(member, ws);
    expect(list.map((row) => [row.kind, row.name, row.position])).toEqual([
      ['project', 'Site', 0],
      ['document', 'Plan', 1],
      ['view', 'Urgent', 2],
    ]);
    expect(list[1]!.documentKind).toBe('text');
    expect(list[2]!.view).toEqual({
      projectId: project.id,
      projectName: 'Site',
      filter: { priority: 'URGENT' },
      layout: {},
    });
  });

  test('keeping one twice is once; taking it out, and out again, is harmless', async () => {
    const { member, project, ws } = await setup();
    await keep(member, ws, 'project', project.id);
    expect((await keep(member, ws, 'project', project.id)).statusCode).toBe(204);
    expect(await listOf(member, ws)).toHaveLength(1);
    expect((await keep(member, ws, 'project', project.id, false)).statusCode).toBe(204);
    expect((await keep(member, ws, 'project', project.id, false)).statusCode).toBe(204);
    expect(await listOf(member, ws)).toEqual([]);
  });

  test('reordered as a whole; an order missing one, or naming another’s, is refused', async () => {
    const { owner, member, project, ws, doc, view } = await setup();
    await keep(member, ws, 'project', project.id);
    await keep(member, ws, 'document', doc.id);
    await keep(member, ws, 'view', view.id);
    const [board, page, saved] = await listOf(member, ws);
    const moved = await reorder(member, ws, [saved!.id, board!.id, page!.id]);
    expect(moved.statusCode).toBe(200);
    expect(moved.json<{ favourites: Favourite[] }>().favourites.map((row) => row.id)).toEqual([
      saved!.id,
      board!.id,
      page!.id,
    ]);
    expect((await listOf(member, ws)).map((row) => row.kind)).toEqual([
      'view',
      'project',
      'document',
    ]);
    expect((await reorder(member, ws, [saved!.id, board!.id])).statusCode).toBe(409);
    await keep(owner, ws, 'project', project.id);
    const [theirs] = await listOf(owner, ws);
    expect((await reorder(member, ws, [saved!.id, board!.id, theirs!.id])).statusCode).toBe(409);
  });

  test('each person’s own: another’s favourites are not listed', async () => {
    const { owner, member, project, ws } = await setup();
    await keep(member, ws, 'project', project.id);
    expect(await listOf(owner, ws)).toEqual([]);
    expect(await listOf(member, ws)).toHaveLength(1);
  });

  test(`at most ${FAVOURITES_MAX} in a workspace`, async () => {
    const { owner, member, workspace, ws, project } = await setup();
    const { db } = await getHarness();
    const made = await db
      .insert(documents)
      .values(
        Array.from({ length: FAVOURITES_MAX }, (_, n) => ({
          workspaceId: workspace.id,
          title: `Page ${n}`,
          createdBy: owner.id,
        })),
      )
      .returning({ id: documents.id });
    await db.insert(favourites).values(
      made.map((row, position) => ({
        workspaceId: workspace.id,
        userId: member.id,
        kind: 'document' as const,
        targetId: row.id,
        position,
      })),
    );
    const over = await keep(member, ws, 'project', project.id);
    expect(over.statusCode).toBe(409);
    expect(over.json().error).toBe('too_many_favourites');
    // One already kept is still once, not refused.
    expect((await keep(member, ws, 'document', made[0]!.id)).statusCode).toBe(204);
    const kept = await db.select().from(favourites).where(eq(favourites.userId, member.id));
    expect(kept).toHaveLength(FAVOURITES_MAX);
  });

  test('a deleted board, document or view drops out, and stops counting', async () => {
    const { owner, member, workspace, project, ws, doc, view } = await setup();
    const other = await createProject(owner, workspace.id, 'Other');
    await keep(member, ws, 'document', doc.id);
    await keep(member, ws, 'view', view.id);
    await keep(member, ws, 'project', other.id);
    expect(
      (await request(`${ws}/documents/${doc.id}`, { method: 'DELETE', actor: owner })).statusCode,
    ).toBe(204);
    expect((await listOf(member, ws)).map((row) => row.kind)).toEqual(['view', 'project']);
    // Deleting the board takes its saved views with it.
    expect(
      (await request(`${ws}/projects/${project.id}`, { method: 'DELETE', actor: owner }))
        .statusCode,
    ).toBe(204);
    const left = await listOf(member, ws);
    expect(left.map((row) => row.targetId)).toEqual([other.id]);
    // The next change clears what is gone, so it no longer counts.
    expect((await reorder(member, ws, [left[0]!.id])).statusCode).toBe(200);
    const { db } = await getHarness();
    expect(await db.select().from(favourites).where(eq(favourites.userId, member.id))).toHaveLength(
      1,
    );
  });

  test('a document that is not this workspace’s is never listed, even if a row points at it', async () => {
    const { member, workspace, ws } = await setup();
    const stranger = await createActor('Stranger');
    const elsewhere = await createWorkspace(stranger, 'Elsewhere');
    const hidden = (
      await request(`/workspaces/${elsewhere.id}/documents`, {
        method: 'POST',
        actor: stranger,
        payload: { title: 'Their secrets' },
      })
    ).json().document as { id: string };
    const { db } = await getHarness();
    await db.insert(favourites).values({
      workspaceId: workspace.id,
      userId: member.id,
      kind: 'document',
      targetId: hidden.id,
    });
    expect(await listOf(member, ws)).toEqual([]);
  });
});

describe('what is refused', () => {
  test('another workspace’s target, a stranger, and a bad id, all as not found', async () => {
    const { member, project, ws, doc, view } = await setup();
    const stranger = await createActor('Stranger');
    const elsewhere = await createWorkspace(stranger, 'Elsewhere');
    const theirs = `/workspaces/${elsewhere.id}`;
    expect((await keep(stranger, theirs, 'project', project.id)).statusCode).toBe(404);
    expect((await keep(stranger, theirs, 'document', doc.id)).statusCode).toBe(404);
    expect((await keep(stranger, theirs, 'view', view.id)).statusCode).toBe(404);
    expect((await keep(stranger, ws, 'project', project.id)).statusCode).toBe(404);
    expect((await keep(member, ws, 'project', 'nope')).statusCode).toBe(404);
    expect((await keep(member, ws, 'issue', project.id)).statusCode).toBe(400);
    // A board's id is not a document's.
    expect((await keep(member, ws, 'document', project.id)).statusCode).toBe(404);
    expect(await listOf(stranger, theirs)).toEqual([]);
  });

  test('a deleted account takes its favourites with it', async () => {
    const { member, project, ws } = await setup();
    await keep(member, ws, 'project', project.id);
    await request('/auth/me', {
      method: 'DELETE',
      actor: member,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    const { db } = await getHarness();
    expect(await db.select().from(favourites).where(eq(favourites.userId, member.id))).toEqual([]);
  });
});
