import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { posts, workspaceMembers } from '@robis/database';
import { and, eq } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  recordQueries,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * A newcomer's catch-up: the charter, the last decisions, the last
 * retrospective's Try next cards, open issues with nobody on them, meetings
 * to come and recent handover notes. Read only, offered on Home in their
 * first two weeks, each part as they may read it: nothing from a private
 * board they are not on, nothing from another workspace.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;

type CatchUp = {
  offered: boolean;
  charter: { documentId: string; title: string } | null;
  decisions: { key: string; title: string }[];
  lastRetro: { boardName: string; subjectName: string; tryNext: { body: string }[] } | null;
  unassigned: { key: string; title: string; boardName: string }[];
  meetings: { title: string }[];
  handovers: { authorName: string; body: string }[];
};

async function made<T>(actor: Actor, url: string, payload: object, key: string): Promise<T> {
  const response = await request(url, { method: 'POST', actor, payload });
  expect(response.statusCode).toBe(201);
  return response.json()[key] as T;
}

const catchUpOf = async (actor: Actor, workspaceId: string) => {
  const response = await request(`/workspaces/${workspaceId}/catch-up`, { actor });
  return { status: response.statusCode, body: response.json() as CatchUp };
};

async function decide(actor: Actor, base: string, title: string, projectId?: string) {
  const decision = await made<{ id: string }>(
    actor,
    `${base}/decisions`,
    { title, statement: `${title}, said in full`, ...(projectId ? { projectId } : {}) },
    'decision',
  );
  const decided = await request(`${base}/decisions/${decision.id}/decide`, {
    method: 'POST',
    actor,
  });
  expect(decided.statusCode).toBe(200);
}

async function retroWith(
  actor: Actor,
  base: string,
  projectId: string,
  name: string,
  card: string,
) {
  const cycle = await made<{ id: string }>(
    actor,
    `${base}/projects/${projectId}/cycles`,
    { name, startsOn: '2026-12-01', endsOn: '2026-12-14', timeZone: 'UTC' },
    'cycle',
  );
  const retro = await made<{ id: string }>(
    actor,
    `${base}/projects/${projectId}/retros`,
    { subjectKind: 'cycle', subjectId: cycle.id },
    'retro',
  );
  await made(actor, `${base}/retros/${retro.id}/cards`, { column: 'try_next', body: card }, 'card');
}

/** A team a newcomer joins, with a private board they are not on and another workspace. */
async function team() {
  const owner = await createActor('Owner');
  const leaver = await createActor('Leaver');
  const newcomer = await createActor('Newcomer');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner);
  const base = `/workspaces/${workspace.id}`;
  await addMember(owner, workspace.id, leaver, 'MEMBER');
  const project = await createProject(owner, workspace.id);

  const charterDoc = await made<{ id: string }>(
    owner,
    `${base}/documents`,
    { title: 'How we work' },
    'document',
  );
  const chosen = await request(`${base}/documents/${charterDoc.id}/charter`, {
    method: 'PUT',
    actor: owner,
  });
  expect(chosen.statusCode).toBe(200);

  for (let n = 1; n <= 6; n++) await decide(owner, base, `Decision ${n}`, project.id);
  await retroWith(owner, base, project.id, 'Cycle 1', 'Pair on reviews');
  await made(owner, `${base}/projects/${project.id}/issues`, { title: 'Nobody’s yet' }, 'issue');
  await made(
    owner,
    `${base}/meetings`,
    { title: 'Planning', startsAt: new Date(Date.now() + DAY_MS).toISOString() },
    'meeting',
  );
  const note = await request(`${base}/members/${leaver.id}/handover`, {
    method: 'POST',
    actor: leaver,
    payload: { note: 'The deploy key is with the owner.' },
  });
  expect(note.statusCode).toBe(200);
  await request(`${base}/members/me`, { method: 'DELETE', actor: leaver });

  // A private board the newcomer is not on, holding the newest of everything.
  const hidden = await made<{ id: string }>(
    owner,
    `${base}/projects`,
    { name: 'Hush', key: 'HUSH', private: true },
    'project',
  );
  await decide(owner, base, 'Secret decision', hidden.id);
  await retroWith(owner, base, hidden.id, 'Secret cycle', 'Secret card');
  await made(owner, `${base}/projects/${hidden.id}/issues`, { title: 'Secret open' }, 'issue');

  // Another workspace's work, never shown here.
  const other = await createWorkspace(owner, 'Other');
  const otherBoard = await createProject(owner, other.id, 'Other Board');
  await made(
    owner,
    `/workspaces/${other.id}/projects/${otherBoard.id}/issues`,
    { title: 'Elsewhere open' },
    'issue',
  );

  await addMember(owner, workspace.id, newcomer, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  return { owner, newcomer, guest, workspace, base, project, hidden };
}

describe('what a newcomer reads', () => {
  test('the charter, the last five decisions, the last retrospective and the rest', async () => {
    const { newcomer, workspace, project } = await team();
    const { status, body } = await catchUpOf(newcomer, workspace.id);
    expect(status).toBe(200);
    expect(body.offered).toBe(true);
    expect(body.charter?.title).toBe('How we work');
    expect(body.decisions.map((d) => d.title)).toEqual([
      'Decision 6',
      'Decision 5',
      'Decision 4',
      'Decision 3',
      'Decision 2',
    ]);
    expect(body.lastRetro).toMatchObject({
      boardName: 'Web App',
      subjectName: 'Cycle 1',
      tryNext: [expect.objectContaining({ body: 'Pair on reviews' })],
    });
    expect(body.unassigned.map((i) => i.title)).toEqual(['Nobody’s yet']);
    expect(body.unassigned[0]?.key.startsWith(`${(project as { key: string }).key}-`)).toBe(true);
    expect(body.meetings.map((m) => m.title)).toEqual(['Planning']);
    expect(body.handovers).toEqual([
      expect.objectContaining({ authorName: 'Leaver', body: 'The deploy key is with the owner.' }),
    ]);
  });

  test('nothing from a private board they are not on, or from another workspace', async () => {
    const { newcomer, workspace } = await team();
    const text = JSON.stringify((await catchUpOf(newcomer, workspace.id)).body);
    for (const secret of [
      'Secret decision',
      'Secret card',
      'Secret cycle',
      'Secret open',
      'Hush',
      'Elsewhere open',
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  test('someone on the private board reads it there too', async () => {
    const { owner, workspace } = await team();
    const { body } = await catchUpOf(owner, workspace.id);
    expect(body.decisions[0]?.title).toBe('Secret decision');
    expect(body.lastRetro?.subjectName).toBe('Secret cycle');
    expect(body.unassigned.map((i) => i.title)).toContain('Secret open');
  });

  test('a guest reads it as they read the rest of the workspace', async () => {
    const { guest, workspace } = await team();
    const { status, body } = await catchUpOf(guest, workspace.id);
    expect(status).toBe(200);
    expect(body.handovers).toHaveLength(1);
    expect(JSON.stringify(body)).not.toContain('Secret');
  });

  test('handover notes older than 60 days are left out', async () => {
    const { newcomer, workspace } = await team();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(posts)
      .set({ createdAt: new Date(Date.now() - 61 * DAY_MS) })
      .where(and(eq(posts.workspaceId, workspace.id), eq(posts.kind, 'handover')));
    expect((await catchUpOf(newcomer, workspace.id)).body.handovers).toEqual([]);
  });

  test('is read in a fixed number of queries', async () => {
    const { newcomer, workspace, base, project, owner } = await team();
    const first = recordQueries();
    await catchUpOf(newcomer, workspace.id);
    const few = first().length;
    for (let n = 0; n < 4; n++) {
      await made(owner, `${base}/projects/${project.id}/issues`, { title: `More ${n}` }, 'issue');
    }
    const again = recordQueries();
    await catchUpOf(newcomer, workspace.id);
    expect(again().length).toBe(few);
  });
});

describe('who is offered it', () => {
  test('not the workspace’s maker, and not someone here more than two weeks', async () => {
    const { owner, newcomer, workspace } = await team();
    expect((await catchUpOf(owner, workspace.id)).body.offered).toBe(false);
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(workspaceMembers)
      .set({ createdAt: new Date(Date.now() - 15 * DAY_MS) })
      .where(
        and(
          eq(workspaceMembers.workspaceId, workspace.id),
          eq(workspaceMembers.userId, newcomer.id),
        ),
      );
    const later = await catchUpOf(newcomer, workspace.id);
    // Still readable from its link; only no longer offered on Home.
    expect(later.status).toBe(200);
    expect(later.body.offered).toBe(false);
  });

  test('someone outside the workspace finds nothing', async () => {
    const { workspace } = await team();
    const stranger = await createActor('Stranger');
    expect((await catchUpOf(stranger, workspace.id)).status).toBe(404);
  });
});
