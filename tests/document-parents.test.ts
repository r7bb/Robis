import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { DOCUMENT_DEPTH_MAX } from '@robis/shared';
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
 * Pages inside pages: a document may sit inside another in its workspace,
 * never inside itself or one of its own pages, at most DOCUMENT_DEPTH_MAX
 * levels deep counting the pages it brings, and deleting a parent lifts
 * its pages to the top level rather than taking them with it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Doc = { id: string; title: string; parentId: string | null };

async function space(name = 'Engineering') {
  const owner = await createActor(`Owner ${name}`);
  const workspace = await createWorkspace(owner, name);
  const ws = `/workspaces/${workspace.id}`;
  const make = async (title: string, parentId?: string) => {
    const made = await request(`${ws}/documents`, {
      method: 'POST',
      actor: owner,
      payload: { title, ...(parentId ? { parentId } : {}) },
    });
    expect(made.statusCode).toBe(201);
    return made.json<{ document: Doc }>().document;
  };
  return { owner, workspace, ws, make };
}

const move = (actor: Actor, ws: string, documentId: string, parentId: string | null) =>
  request(`${ws}/documents/${documentId}/parent`, {
    method: 'PUT',
    actor,
    payload: { parentId },
  });

const listed = async (actor: Actor, ws: string) =>
  (await request(`${ws}/documents`, { actor })).json<{ documents: Doc[] }>().documents;

describe('documents inside documents', () => {
  test('a document starts inside another, moves, and goes back to the top level', async () => {
    const { owner, ws, make } = await space();
    const handbook = await make('Handbook');
    const holidays = await make('Holidays', handbook.id);
    expect(holidays.parentId).toBe(handbook.id);

    const loose = await make('Expenses');
    expect(loose.parentId).toBeNull();
    const moved = await move(owner, ws, loose.id, handbook.id);
    expect(moved.statusCode).toBe(200);
    expect(moved.json<{ document: Doc }>().document.parentId).toBe(handbook.id);

    const one = await request(`${ws}/documents/${loose.id}`, { actor: owner });
    expect(one.json<{ document: Doc }>().document.parentId).toBe(handbook.id);

    const back = await move(owner, ws, loose.id, null);
    expect(back.statusCode).toBe(200);
    expect(back.json<{ document: Doc }>().document.parentId).toBeNull();

    const byId = new Map((await listed(owner, ws)).map((doc) => [doc.id, doc.parentId]));
    expect(byId.get(holidays.id)).toBe(handbook.id);
    expect(byId.get(loose.id)).toBeNull();
  });

  test('never inside itself', async () => {
    const { owner, ws, make } = await space();
    const doc = await make('Notes');
    const refused = await move(owner, ws, doc.id, doc.id);
    expect(refused.statusCode).toBe(400);
    expect(refused.json<{ error: string }>().error).toBe('parent_self');
  });

  test('never inside one of its own pages', async () => {
    const { owner, ws, make } = await space();
    const top = await make('Top');
    const middle = await make('Middle', top.id);
    const bottom = await make('Bottom', middle.id);

    for (const below of [middle, bottom]) {
      const refused = await move(owner, ws, top.id, below.id);
      expect(refused.statusCode).toBe(400);
      expect(refused.json<{ error: string }>().error).toBe('parent_cycle');
    }
    const top2 = (await listed(owner, ws)).find((doc) => doc.id === top.id);
    expect(top2?.parentId).toBeNull();
  });

  test('never inside a document from another workspace', async () => {
    const mine = await space('Mine');
    const theirs = await space('Theirs');
    const doc = await mine.make('Mine');
    const elsewhere = await theirs.make('Theirs');

    const moved = await move(mine.owner, mine.ws, doc.id, elsewhere.id);
    expect(moved.statusCode).toBe(400);
    expect(moved.json<{ error: string }>().error).toBe('bad_parent');

    const started = await request(`${mine.ws}/documents`, {
      method: 'POST',
      actor: mine.owner,
      payload: { title: 'Sneaky', parentId: elsewhere.id },
    });
    expect(started.statusCode).toBe(400);
    expect(started.json<{ error: string }>().error).toBe('bad_parent');
  });

  test('never on a board from another workspace', async () => {
    const mine = await space('Mine');
    const theirs = await space('Theirs');
    const board = await createProject(theirs.owner, theirs.workspace.id, 'Their board');

    const started = await request(`${mine.ws}/documents`, {
      method: 'POST',
      actor: mine.owner,
      payload: { title: 'Sneaky', projectId: board.id },
    });
    expect(started.statusCode).toBe(404);
    expect(await listed(theirs.owner, theirs.ws)).toEqual([]);
  });

  test(`at most ${DOCUMENT_DEPTH_MAX} levels, counting the pages a move brings`, async () => {
    const { owner, ws, make } = await space();
    let parent = await make('Level 1');
    for (let level = 2; level <= DOCUMENT_DEPTH_MAX; level++) {
      parent = await make(`Level ${level}`, parent.id);
    }

    const tooDeep = await request(`${ws}/documents`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'One too many', parentId: parent.id },
    });
    expect(tooDeep.statusCode).toBe(400);
    expect(tooDeep.json<{ error: string }>().error).toBe('parent_too_deep');

    // A page with one inside it fits at the second-to-last level, not the last.
    const branch = await make('Branch');
    await make('Leaf', branch.id);
    const levels = (await listed(owner, ws)).filter((doc) => doc.title.startsWith('Level '));
    const level = (n: number) => levels.find((doc) => doc.title === `Level ${n}`)!;
    const last = await move(owner, ws, branch.id, level(DOCUMENT_DEPTH_MAX).id);
    expect(last.statusCode).toBe(400);
    expect(last.json<{ error: string }>().error).toBe('parent_too_deep');
    const fits = await move(owner, ws, branch.id, level(DOCUMENT_DEPTH_MAX - 2).id);
    expect(fits.statusCode).toBe(200);
  });

  test('deleting a parent lifts its pages to the top level', async () => {
    const { owner, ws, make } = await space();
    const parent = await make('Old handbook');
    const kept = await make('Still useful', parent.id);
    const deeper = await make('Also useful', kept.id);

    const gone = await request(`${ws}/documents/${parent.id}`, { method: 'DELETE', actor: owner });
    expect(gone.statusCode).toBe(204);

    const byId = new Map((await listed(owner, ws)).map((doc) => [doc.id, doc.parentId]));
    expect(byId.has(parent.id)).toBe(false);
    expect(byId.get(kept.id)).toBeNull();
    expect(byId.get(deeper.id)).toBe(kept.id);
  });

  test('a guest may read where a document sits but not move it', async () => {
    const { owner, workspace, ws, make } = await space();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    const parent = await make('Parent');
    const child = await make('Child');

    expect((await move(guest, ws, child.id, parent.id)).statusCode).toBe(403);
    expect((await listed(guest, ws)).find((doc) => doc.id === child.id)?.parentId).toBeNull();
  });
});
