import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { hillPositions } from '@robis/database';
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
 * Hill charts: a board's milestones (or, with none, its open parent
 * issues) placed on a hill. Every move is kept, newest first in the
 * history; a move to where a dot already stands keeps nothing; a guest
 * reads but may not move; and another board's or workspace's subject is
 * refused.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Subject = {
  id: string;
  kind: string;
  name: string;
  key: string | null;
  position: number | null;
  movedByName: string | null;
  weekAgo: number | null;
};
type Hill = {
  kind: string;
  subjects: Subject[];
  history: { subjectId: string; name: string; position: number; movedByName: string | null }[];
};

async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id, 'Website');
  const ws = `/workspaces/${workspace.id}`;
  return { owner, workspace, project, ws };
}

const hillPath = (ws: string, projectId: string) => `${ws}/projects/${projectId}/hill`;

const read = async (actor: Actor, ws: string, projectId: string) =>
  (await request(hillPath(ws, projectId), { actor })).json<Hill>();

const move = (
  actor: Actor,
  ws: string,
  projectId: string,
  subjectId: string,
  position: number,
  kind = 'milestone',
) =>
  request(hillPath(ws, projectId), {
    method: 'POST',
    actor,
    payload: { kind, subjectId, position },
  });

async function milestone(actor: Actor, ws: string, projectId: string, name: string) {
  const made = await request(`${ws}/projects/${projectId}/milestones`, {
    method: 'POST',
    actor,
    payload: { name },
  });
  expect(made.statusCode).toBe(201);
  return made.json<{ milestone: { id: string } }>().milestone.id;
}

async function file(actor: Actor, ws: string, projectId: string, title: string, parentId?: string) {
  const made = await request(`${ws}/projects/${projectId}/issues`, {
    method: 'POST',
    actor,
    payload: { title, ...(parentId ? { parentId } : {}) },
  });
  expect(made.statusCode).toBe(201);
  return made.json<{ issue: { id: string; key: string } }>().issue;
}

describe('hill charts', () => {
  test('a milestone placed is saved, shown with who moved it, and kept in the history newest first', async () => {
    const { owner, project, ws } = await board();
    const beta = await milestone(owner, ws, project.id, 'Beta');
    const launch = await milestone(owner, ws, project.id, 'Launch');

    const before = await read(owner, ws, project.id);
    expect(before.kind).toBe('milestone');
    expect(before.subjects.map((s) => [s.name, s.position])).toEqual([
      ['Beta', null],
      ['Launch', null],
    ]);
    expect(before.history).toEqual([]);

    const first = await move(owner, ws, project.id, beta, 30);
    expect(first.statusCode).toBe(201);
    await move(owner, ws, project.id, launch, 10);
    const last = await move(owner, ws, project.id, beta, 65);
    const hill = last.json<Hill>();
    expect(hill.subjects).toEqual([
      expect.objectContaining({ id: beta, kind: 'milestone', position: 65, movedByName: 'Owner' }),
      expect.objectContaining({ id: launch, position: 10 }),
    ]);
    // Newest first: the second move of Beta, then Launch, then Beta's first.
    expect(hill.history.map((h) => [h.name, h.position])).toEqual([
      ['Beta', 65],
      ['Launch', 10],
      ['Beta', 30],
    ]);

    // To where it already stands: nothing more kept.
    expect((await move(owner, ws, project.id, beta, 65)).statusCode).toBe(201);
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select()
      .from(hillPositions)
      .where(eq(hillPositions.projectId, project.id));
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.movedBy === owner.id)).toBe(true);
  });

  test('where a dot stood a week ago comes back as its ghost', async () => {
    const { owner, project, ws } = await board();
    const beta = await milestone(owner, ws, project.id, 'Beta');
    await move(owner, ws, project.id, beta, 20);
    const { ownerDb } = await getHarness();
    // That move was made ten days ago.
    await ownerDb
      .update(hillPositions)
      .set({ movedAt: new Date(Date.now() - 10 * 86_400_000) })
      .where(eq(hillPositions.subjectId, beta));
    await move(owner, ws, project.id, beta, 55);

    const [dot] = (await read(owner, ws, project.id)).subjects;
    expect(dot).toMatchObject({ position: 55, weekAgo: 20 });
  });

  test('positions out of range, or another board’s milestone, are refused', async () => {
    const { owner, workspace, project, ws } = await board();
    const beta = await milestone(owner, ws, project.id, 'Beta');
    const other = await createProject(owner, workspace.id, 'Other');
    const theirs = await milestone(owner, ws, other.id, 'Theirs');

    expect((await move(owner, ws, project.id, beta, 101)).statusCode).toBe(400);
    expect((await move(owner, ws, project.id, beta, -1)).statusCode).toBe(400);
    const elsewhere = await move(owner, ws, project.id, theirs, 40);
    expect(elsewhere.statusCode).toBe(400);
    expect(elsewhere.json<{ error: string }>().error).toBe('not_on_hill');
    // The right board, the wrong kind.
    expect((await move(owner, ws, project.id, beta, 40, 'issue')).statusCode).toBe(400);
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(hillPositions)).toEqual([]);
  });

  test('another workspace’s board and milestones are out of reach', async () => {
    const { owner, project, ws } = await board();
    const ours = await milestone(owner, ws, project.id, 'Ours');
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    const theirBoard = await createProject(stranger, theirs.id, 'Theirs');
    const theirWs = `/workspaces/${theirs.id}`;
    const theirMilestone = await milestone(stranger, theirWs, theirBoard.id, 'Secret');

    // Their board through our workspace is not found, to read or to move.
    expect((await request(hillPath(ws, theirBoard.id), { actor: owner })).statusCode).toBe(404);
    expect((await move(owner, ws, theirBoard.id, theirMilestone, 40)).statusCode).toBe(404);
    // Their milestone on our board is not ours to place.
    expect((await move(owner, ws, project.id, theirMilestone, 40)).statusCode).toBe(400);
    // Nor can they touch ours through their own workspace.
    expect((await move(stranger, theirWs, theirBoard.id, ours, 40)).statusCode).toBe(400);
    expect((await move(stranger, ws, project.id, ours, 40)).statusCode).toBe(404);
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(hillPositions)).toEqual([]);
  });

  test('a guest reads the hill but may not move a dot', async () => {
    const { owner, workspace, project, ws } = await board();
    const beta = await milestone(owner, ws, project.id, 'Beta');
    await move(owner, ws, project.id, beta, 25);
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');

    expect((await read(guest, ws, project.id)).subjects[0]?.position).toBe(25);
    expect((await move(guest, ws, project.id, beta, 80)).statusCode).toBe(403);
    expect((await read(owner, ws, project.id)).subjects[0]?.position).toBe(25);
  });

  test('a board with no milestones puts its open parent issues on the hill', async () => {
    const { owner, project, ws } = await board();
    const parent = await file(owner, ws, project.id, 'Checkout');
    await file(owner, ws, project.id, 'Card form', parent.id);
    const lone = await file(owner, ws, project.id, 'Typo');

    const hill = await read(owner, ws, project.id);
    expect(hill.kind).toBe('issue');
    expect(hill.subjects.map((s) => [s.id, s.key, s.name])).toEqual([
      [parent.id, parent.key, 'Checkout'],
    ]);
    expect((await move(owner, ws, project.id, parent.id, 50, 'issue')).statusCode).toBe(201);
    // An issue with no sub-issues is not on the hill.
    expect((await move(owner, ws, project.id, lone.id, 50, 'issue')).statusCode).toBe(400);

    // Done, it leaves the hill; its moves stay kept but are not read.
    await request(`${ws}/issues/${parent.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status: 'DONE' },
    });
    expect((await read(owner, ws, project.id)).subjects).toEqual([]);
  });

  test('a milestone deleted takes its moves with it', async () => {
    const { owner, project, ws } = await board();
    const beta = await milestone(owner, ws, project.id, 'Beta');
    const launch = await milestone(owner, ws, project.id, 'Launch');
    await move(owner, ws, project.id, beta, 40);
    await move(owner, ws, project.id, launch, 70);

    const gone = await request(`${ws}/milestones/${beta}`, { method: 'DELETE', actor: owner });
    expect(gone.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    const left = await ownerDb.select().from(hillPositions);
    expect(left.map((row) => row.subjectId)).toEqual([launch]);
    expect((await read(owner, ws, project.id)).history.map((h) => h.name)).toEqual(['Launch']);
  });
});
