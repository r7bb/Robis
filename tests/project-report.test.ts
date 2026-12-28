import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { issues } from '@robis/database';
import { eq } from 'drizzle-orm';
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
 * A board's report: its milestones, the decisions made in the period, the
 * issues finished counted by label and type (people only as a number), its
 * cycles planned against finished, retrospectives with their Try next
 * cards, and what is open now. Read as the board is read: a private board
 * only by its people, nothing from another board or workspace, and in a
 * fixed number of queries however much the board holds.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Report = {
  board: { id: string; key: string; name: string };
  period: { from: string; to: string };
  currentCycle: { id: string; name: string } | null;
  milestones: { name: string; total: number; done: number; finished: boolean }[];
  decisions: { key: string; title: string; status: string; decidedAt: string }[];
  finished: {
    total: number;
    people: number;
    byLabel: { name: string; count: number }[];
    byType: { name: string; count: number }[];
    unlabelled: number;
    untyped: number;
  };
  cycles: { name: string; planned: number; finished: number }[];
  retros: { subjectName: string; tryNext: { body: string }[] }[];
  open: { count: number; oldest: { key: string; title: string }[] };
};

const DAY_MS = 86_400_000;

const reportOf = (actor: Actor, ws: string, projectId: string, query = '') =>
  request(`${ws}/projects/${projectId}/report${query}`, { actor });

async function fileIssue(actor: Actor, ws: string, projectId: string, payload: object) {
  const made = await request(`${ws}/projects/${projectId}/issues`, {
    method: 'POST',
    actor,
    payload,
  });
  expect(made.statusCode).toBe(201);
  return made.json().issue as { id: string; number: number };
}

const patch = async (actor: Actor, ws: string, issueId: string, payload: object) => {
  const changed = await request(`${ws}/issues/${issueId}`, { method: 'PATCH', actor, payload });
  expect(changed.statusCode).toBe(200);
};

async function made<T>(actor: Actor, url: string, payload: object, key: string): Promise<T> {
  const response = await request(url, { method: 'POST', actor, payload });
  expect(response.statusCode).toBe(201);
  return response.json()[key] as T;
}

/** A board with a week's work on it, and a second board whose work must stay out. */
async function world() {
  const owner = await createActor('Owner');
  const ana = await createActor('Ana');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, ana, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  const project = await createProject(owner, workspace.id);
  const other = await createProject(owner, workspace.id, 'Other Board');

  const bug = await made<{ id: string }>(
    owner,
    `${ws}/labels`,
    { name: 'Bug', colour: 'sky' },
    'label',
  );
  const today = new Date().toISOString().slice(0, 10);
  const cycle = await made<{ id: string }>(
    owner,
    `${ws}/projects/${project.id}/cycles`,
    {
      name: 'Cycle 1',
      startsOn: new Date(Date.now() - 3 * DAY_MS).toISOString().slice(0, 10),
      endsOn: new Date(Date.now() + 7 * DAY_MS).toISOString().slice(0, 10),
      timeZone: 'UTC',
    },
    'cycle',
  );
  const beta = await made<{ id: string }>(
    owner,
    `${ws}/projects/${project.id}/milestones`,
    { name: 'Beta', targetOn: today },
    'milestone',
  );

  const done1 = await fileIssue(owner, ws, project.id, { title: 'Fix login', labelIds: [bug.id] });
  const done2 = await fileIssue(owner, ws, project.id, { title: 'Write docs' });
  const open1 = await fileIssue(owner, ws, project.id, { title: 'Oldest open' });
  await fileIssue(owner, ws, project.id, { title: 'Newer open' });
  await patch(owner, ws, done1.id, {
    assigneeId: ana.id,
    cycleId: cycle.id,
    milestoneId: beta.id,
  });
  await patch(owner, ws, done1.id, { status: 'DONE' });
  await patch(owner, ws, done2.id, { assigneeId: ana.id, status: 'DONE', cycleId: cycle.id });
  await patch(owner, ws, open1.id, { cycleId: cycle.id, milestoneId: beta.id });

  // The other board's finished work and decision, which must never show.
  const elsewhere = await fileIssue(owner, ws, other.id, {
    title: 'Elsewhere',
    labelIds: [bug.id],
  });
  await patch(owner, ws, elsewhere.id, { status: 'DONE' });

  const decision = await made<{ id: string }>(
    owner,
    `${ws}/decisions`,
    { title: 'Ship on Fridays', statement: 'We ship on Fridays', projectId: project.id },
    'decision',
  );
  expect(
    (await request(`${ws}/decisions/${decision.id}/decide`, { method: 'POST', actor: owner }))
      .statusCode,
  ).toBe(200);
  const otherDecision = await made<{ id: string }>(
    owner,
    `${ws}/decisions`,
    { title: 'Not this board', statement: 'Elsewhere', projectId: other.id },
    'decision',
  );
  await request(`${ws}/decisions/${otherDecision.id}/decide`, { method: 'POST', actor: owner });
  // Proposed only: not made yet, so not in the report.
  await made(
    owner,
    `${ws}/decisions`,
    { title: 'Still open', statement: 'Maybe', projectId: project.id },
    'decision',
  );

  const retro = await made<{ id: string }>(
    owner,
    `${ws}/projects/${project.id}/retros`,
    { subjectKind: 'cycle', subjectId: cycle.id },
    'retro',
  );
  for (const [column, body] of [
    ['try_next', 'Pair on reviews'],
    ['went_well', 'Shipped Beta'],
  ] as const) {
    await made(owner, `${ws}/retros/${retro.id}/cards`, { column, body }, 'card');
  }

  return { owner, ana, guest, workspace, ws, project, other };
}

describe('what the report holds', () => {
  test('the board’s life so far, section by section', async () => {
    const { owner, ws, project } = await world();
    const response = await reportOf(owner, ws, project.id);
    expect(response.statusCode).toBe(200);
    const report = response.json() as Report;

    expect(report.board.name).toBe('Web App');
    expect(report.currentCycle?.name).toBe('Cycle 1');
    expect(report.milestones).toEqual([
      expect.objectContaining({ name: 'Beta', total: 2, done: 1, finished: false }),
    ]);
    expect(report.decisions.map((d) => [d.key, d.title, d.status])).toEqual([
      ['DEC-1', 'Ship on Fridays', 'decided'],
    ]);
    expect(report.finished).toEqual({
      total: 2,
      people: 1,
      byLabel: [{ name: 'Bug', count: 1 }],
      byType: [],
      unlabelled: 1,
      untyped: 2,
    });
    expect(report.cycles).toEqual([
      expect.objectContaining({ name: 'Cycle 1', planned: 3, finished: 2 }),
    ]);
    expect(report.retros).toEqual([
      expect.objectContaining({
        subjectName: 'Cycle 1',
        tryNext: [expect.objectContaining({ body: 'Pair on reviews' })],
      }),
    ]);
    expect(report.open.count).toBe(2);
    expect(report.open.oldest.map((issue) => issue.title)).toEqual(['Oldest open', 'Newer open']);
    expect(report.open.oldest[0]?.key).toBe(`${project.key}-3`);
  });

  test('never names a person or counts their work one by one', async () => {
    const { owner, ana, ws, project } = await world();
    const body = (await reportOf(owner, ws, project.id)).body;
    expect(body).not.toContain(ana.id);
    expect(body).not.toContain('Ana');
  });

  test('a period before the work finished counts none of it, and leaves out its decision', async () => {
    const { owner, ws, project } = await world();
    const from = new Date(Date.now() - 10 * DAY_MS).toISOString();
    const to = new Date(Date.now() - 9 * DAY_MS).toISOString();
    const report = (
      await reportOf(owner, ws, project.id, `?from=${from}&to=${to}`)
    ).json() as Report;
    expect(report.finished.total).toBe(0);
    expect(report.decisions).toEqual([]);
    expect(report.retros).toEqual([]);
    // Open now is now, whatever the period.
    expect(report.open.count).toBe(2);
  });

  test('a period that ends before it starts is refused', async () => {
    const { owner, ws, project } = await world();
    const from = new Date().toISOString();
    const to = new Date(Date.now() - DAY_MS).toISOString();
    expect((await reportOf(owner, ws, project.id, `?from=${from}&to=${to}`)).statusCode).toBe(400);
  });

  test('work finished on another board stays on that board’s report', async () => {
    const { owner, ws, other } = await world();
    const report = (await reportOf(owner, ws, other.id)).json() as Report;
    expect(report.finished.total).toBe(1);
    expect(report.decisions.map((d) => d.title)).toEqual(['Not this board']);
    expect(report.retros).toEqual([]);
    expect(report.milestones).toEqual([]);
  });

  test('issues waiting in triage are not open work on the board', async () => {
    const { owner, ws, project } = await world();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(issues)
      .set({ triageEnteredAt: new Date() })
      .where(eq(issues.title, 'Newer open'));
    const report = (await reportOf(owner, ws, project.id)).json() as Report;
    expect(report.open.count).toBe(1);
  });

  test('is read in a fixed number of queries, however many issues', async () => {
    const { owner, ws, project } = await world();
    const stop = recordQueries();
    await reportOf(owner, ws, project.id);
    const few = stop().length;
    for (let i = 0; i < 5; i++) {
      await fileIssue(owner, ws, project.id, { title: `More ${i}` });
    }
    const again = recordQueries();
    await reportOf(owner, ws, project.id);
    expect(again().length).toBe(few);
  });
});

describe('who reads it', () => {
  test('a guest reads the board’s report as they read the board', async () => {
    const { guest, ws, project } = await world();
    const response = await reportOf(guest, ws, project.id);
    expect(response.statusCode).toBe(200);
    expect((response.json() as Report).finished.total).toBe(2);
  });

  test('someone outside the workspace finds nothing', async () => {
    const { ws, project } = await world();
    const stranger = await createActor('Stranger');
    expect((await reportOf(stranger, ws, project.id)).statusCode).toBe(404);
  });

  test('a board of another workspace is not found through this one', async () => {
    const { owner, ws } = await world();
    const elsewhere = await createWorkspace(owner, 'Elsewhere');
    const theirs = await createProject(owner, elsewhere.id, 'Their Board');
    expect((await reportOf(owner, ws, theirs.id)).statusCode).toBe(404);
  });

  test('a private board’s report is only for the people on it', async () => {
    const { owner, ana, ws, project } = await world();
    const turned = await request(`${ws}/projects/${project.id}/privacy`, {
      method: 'PUT',
      actor: owner,
      payload: { private: true, keep: [] },
    });
    expect(turned.statusCode).toBe(200);
    expect((await reportOf(ana, ws, project.id)).statusCode).toBe(404);
    expect((await reportOf(owner, ws, project.id)).statusCode).toBe(200);
  });
});
