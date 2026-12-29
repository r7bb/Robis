import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { rewindBoardAt } from '@robis/api/rewind-report';
import { buildBoardSnapshot, recordAudit } from '@robis/database';
import { sql } from 'drizzle-orm';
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
 * Rewind's routes (R4): a board at a past moment and its timeline's ticks,
 * read as the board is read now. Outsiders, another workspace's board and
 * a private board the reader is not on are all the same 404; a guest reads
 * a board they may read. The answer says the stretch of the trail it was
 * rebuilt from, and whether it verifies: an event in it changed behind the
 * application's back turns that to could not verify, naming the event.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Card = { id: string; key: string; title: string; status?: string; priority?: string };

const pause = () => new Promise((resolve) => setTimeout(resolve, 15));

async function fileIssue(actor: Actor, ws: string, projectId: string, payload: object) {
  const made = await request(`${ws}/projects/${projectId}/issues`, {
    method: 'POST',
    actor,
    payload,
  });
  expect(made.statusCode).toBe(201);
  return made.json().issue as { id: string };
}

const patch = async (actor: Actor, ws: string, issueId: string, payload: object) => {
  const changed = await request(`${ws}/issues/${issueId}`, { method: 'PATCH', actor, payload });
  expect(changed.statusCode).toBe(200);
};

const rewindAt = (actor: Actor | undefined, ws: string, projectId: string, at: Date) =>
  request(`${ws}/projects/${projectId}/rewind?at=${encodeURIComponent(at.toISOString())}`, {
    actor,
  });

/** A board's short history, with the moments between its changes. */
async function world() {
  const owner = await createActor('Owner');
  const ana = await createActor('Ana');
  const guest = await createActor('Guest');
  const stranger = await createActor('Stranger');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, ana, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  const project = await createProject(owner, workspace.id);
  const other = await createProject(owner, workspace.id, 'Other Board');

  const beforeAll = new Date(Date.now() - 60_000);
  const login = await fileIssue(owner, ws, project.id, { title: 'Login' });
  const docs = await fileIssue(owner, ws, project.id, { title: 'Docs', priority: 'LOW' });
  await fileIssue(owner, ws, other.id, { title: 'Elsewhere' });
  await pause();
  const filed = new Date();
  await pause();
  await patch(owner, ws, login.id, { status: 'IN_PROGRESS', priority: 'HIGH' });
  await pause();
  const moved = new Date();
  await pause();
  const gone = await request(`${ws}/issues/${docs.id}`, { method: 'DELETE', actor: owner });
  expect(gone.statusCode).toBe(204);
  await patch(owner, ws, login.id, { status: 'DONE' });
  return {
    owner,
    ana,
    guest,
    stranger,
    workspace,
    ws,
    project,
    other,
    login,
    docs,
    beforeAll,
    filed,
    moved,
  };
}

/** Change one event behind the application's back. */
async function alter(eventId: string, from: string, to: string) {
  const { ownerDb } = await getHarness();
  await ownerDb.transaction(async (tx) => {
    await tx.execute(sql`alter table audit_events disable trigger audit_events_append_only`);
    await tx.execute(
      sql`update audit_events set payload = replace(payload, ${from}, ${to}) where id = ${eventId}`,
    );
    await tx.execute(sql`alter table audit_events enable trigger audit_events_append_only`);
  });
}

async function eventWhere(workspaceId: string, condition: ReturnType<typeof sql>) {
  const { ownerDb } = await getHarness();
  const [row] = (await ownerDb.execute(
    sql`select id, seq from audit_events where workspace_id = ${workspaceId} and ${condition}
         order by seq limit 1`,
  )) as unknown as { id: string; seq: number }[];
  return { id: row!.id, seq: Number(row!.seq) };
}

const byTitle = (cards: Card[]) => Object.fromEntries(cards.map((card) => [card.title, card]));

describe('a board at a moment', () => {
  test('shows each issue where it was, deleted ones before they went, nothing of another board', async () => {
    const { owner, ws, project, filed, moved, beforeAll } = await world();

    const first = (await rewindAt(owner, ws, project.id, filed)).json();
    expect(first.board).toMatchObject({ id: project.id, name: 'Web App' });
    expect(first.verify).toEqual({
      ok: true,
      complete: true,
      checked: expect.any(Number),
      boardEvents: 3,
      broken: null,
    });
    expect(first.range.fromSeq).toBe(1);
    const atFiling = byTitle(first.issues);
    expect(Object.keys(atFiling).sort()).toEqual(['Docs', 'Login']);
    expect(atFiling.Login).toMatchObject({ status: 'TODO', priority: 'NONE' });
    expect(atFiling.Docs).toMatchObject({ status: 'TODO', priority: 'LOW' });

    const second = byTitle((await rewindAt(owner, ws, project.id, moved)).json().issues);
    expect(second.Login).toMatchObject({ status: 'IN_PROGRESS', priority: 'HIGH' });
    expect(second.Docs).toBeDefined();

    const now = (await rewindAt(owner, ws, project.id, new Date())).json();
    expect(now.issues.map((card: Card) => [card.title, card.status])).toEqual([['Login', 'DONE']]);
    expect(now.knownFrom.priority).toBeDefined();

    const empty = (await rewindAt(owner, ws, project.id, beforeAll)).json();
    expect(empty).toMatchObject({ range: null, issues: [], verify: { ok: true } });
  });

  test('a moment still ahead is shown as now', async () => {
    const { owner, ws, project } = await world();
    const ahead = new Date(Date.now() + 86_400_000);
    const body = (await rewindAt(owner, ws, project.id, ahead)).json();
    expect(Date.parse(body.at)).toBeLessThanOrEqual(Date.now());
    expect(body.issues).toHaveLength(1);
  });

  test('an event in the range changed behind the application’s back: could not verify, and named', async () => {
    const { owner, ws, workspace, project } = await world();
    const { ownerDb } = await getHarness();
    const [target] = (await ownerDb.execute(
      sql`select id, seq from audit_events where workspace_id = ${workspace.id}
           and event_type = 'issue.status_changed' order by seq limit 1`,
    )) as unknown as { id: string; seq: number }[];
    await ownerDb.transaction(async (tx) => {
      await tx.execute(sql`alter table audit_events disable trigger audit_events_append_only`);
      await tx.execute(
        sql`update audit_events set payload = replace(payload, 'HIGH', 'URGENT')
             where id = ${target!.id}`,
      );
      await tx.execute(sql`alter table audit_events enable trigger audit_events_append_only`);
    });
    const body = (await rewindAt(owner, ws, project.id, new Date())).json();
    expect(body.verify.ok).toBe(false);
    expect(body.verify.broken).toMatchObject({
      seq: Number(target!.seq),
      eventId: target!.id,
      reason: 'altered',
    });
  });

  test('a column from before values were recorded is read from the next move, which is checked too', async () => {
    const { owner, ws, workspace, project } = await world();
    const { db, ownerDb } = await getHarness();
    // An issue filed as the trail recorded them before values (R1): a name only.
    const legacy = crypto.randomUUID();
    const write = (eventType: string, payload: Record<string, unknown>) =>
      db.transaction((tx) =>
        recordAudit(
          tx,
          { id: owner.id, kind: 'human' },
          { workspaceId: workspace.id, entityType: 'issue', entityId: legacy, eventType, payload },
        ),
      );
    await write('issue.created', { key: 'WEB-9', title: 'Old one', projectId: project.id });
    await pause();
    const between = new Date();
    await pause();
    const move = await write('issue.status_changed', {
      key: 'WEB-9',
      title: 'Old one',
      fields: ['status'],
      from: 'IN_REVIEW',
      to: 'DONE',
    });

    const read = async () => (await rewindAt(owner, ws, project.id, between)).json();
    const first = await read();
    expect(byTitle(first.issues)['Old one']).toMatchObject({ status: 'IN_REVIEW' });
    expect(first.verify.ok).toBe(true);

    await ownerDb.transaction(async (tx) => {
      await tx.execute(sql`alter table audit_events disable trigger audit_events_append_only`);
      await tx.execute(
        sql`update audit_events set payload = replace(payload, 'IN_REVIEW', 'TODO')
             where id = ${move.id}`,
      );
      await tx.execute(sql`alter table audit_events enable trigger audit_events_append_only`);
    });
    const second = await read();
    expect(second.verify.ok).toBe(false);
    expect(second.verify.broken).toMatchObject({ seq: move.seq, eventId: move.id });
    expect(byTitle(second.issues)['Old one']?.status).toBeUndefined();
  });
});

describe('who may rewind a board', () => {
  test('outsiders, another workspace’s board and nonsense ids are not found', async () => {
    const { owner, stranger, ws, project } = await world();
    expect((await rewindAt(stranger, ws, project.id, new Date())).statusCode).toBe(404);
    expect((await rewindAt(undefined, ws, project.id, new Date())).statusCode).toBe(401);
    const elsewhere = await createWorkspace(owner, 'Elsewhere');
    const theirs = await createProject(owner, elsewhere.id, 'Their Board');
    expect((await rewindAt(owner, ws, theirs.id, new Date())).statusCode).toBe(404);
    expect((await rewindAt(owner, ws, 'not-a-board', new Date())).statusCode).toBe(404);
    const ticks = await request(`${ws}/projects/${project.id}/rewind/changes`, {
      actor: stranger,
    });
    expect(ticks.statusCode).toBe(404);
  });

  test('a private board only for the people on it; a guest reads a board they may read', async () => {
    const { owner, ana, guest, ws, project } = await world();
    expect((await rewindAt(guest, ws, project.id, new Date())).statusCode).toBe(200);
    const turned = await request(`${ws}/projects/${project.id}/privacy`, {
      method: 'PUT',
      actor: owner,
      payload: { private: true, keep: [] },
    });
    expect(turned.statusCode).toBe(200);
    expect((await rewindAt(ana, ws, project.id, new Date())).statusCode).toBe(404);
    expect((await rewindAt(guest, ws, project.id, new Date())).statusCode).toBe(404);
    const ticks = await request(`${ws}/projects/${project.id}/rewind/changes`, { actor: ana });
    expect(ticks.statusCode).toBe(404);
    expect((await rewindAt(owner, ws, project.id, new Date())).statusCode).toBe(200);
  });

  test('rewinds are limited per minute', async () => {
    const { owner, ws, project } = await world();
    const statuses: number[] = [];
    for (let i = 0; i < 31; i++) {
      statuses.push((await rewindAt(owner, ws, project.id, new Date())).statusCode);
    }
    expect(statuses.slice(0, 30).every((status) => status === 200)).toBe(true);
    expect(statuses[30]).toBe(429);
  });
});

describe('the timeline', () => {
  test('counts the board’s changes per day, not another board’s', async () => {
    const { owner, ws, project } = await world();
    const response = await request(`${ws}/projects/${project.id}/rewind/changes`, {
      actor: owner,
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    const today = new Date().toISOString().slice(0, 10);
    // Made, two filed, a move, a delete and a finish: six events, today.
    expect(body.days).toEqual([{ day: today, count: 6 }]);

    const before = await request(
      `${ws}/projects/${project.id}/rewind/changes?from=2020-01-01T00:00:00Z&to=2020-02-01T00:00:00Z`,
      { actor: owner },
    );
    expect(before.json().days).toEqual([]);
    const backwards = await request(
      `${ws}/projects/${project.id}/rewind/changes?from=2020-02-01T00:00:00Z&to=2020-01-01T00:00:00Z`,
      { actor: owner },
    );
    expect(backwards.statusCode).toBe(400);
  });
});

describe('what a rewind tells whom', () => {
  test('issues in triage are on nobody’s rewound board, a guest’s included', async () => {
    const { owner, guest, ws, project } = await world();
    const on = await request(`${ws}/projects/${project.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { triageEnabled: true },
    });
    expect(on.statusCode).toBe(200);
    await fileIssue(owner, ws, project.id, { title: 'Waiting', triage: true });
    for (const reader of [guest, owner]) {
      const body = (await rewindAt(reader, ws, project.id, new Date())).json();
      expect(body.issues.map((card: Card) => card.title)).toEqual(['Login']);
    }
  });

  test('a member sees the verdict and the board’s own events, not where in the workspace’s trail', async () => {
    const { owner, ana, workspace, ws, project } = await world();
    const { workerDb } = await getHarness();
    const today = new Date().toISOString().slice(0, 10);
    await buildBoardSnapshot(workerDb, {
      workspaceId: workspace.id,
      boardId: project.id,
      day: today,
    });
    await fileIssue(owner, ws, project.id, { title: 'After' });

    const member = (await rewindAt(ana, ws, project.id, new Date())).json();
    expect(member.range).toBeNull();
    expect(member.snapshot).toEqual({ day: today, builtFromSeq: null });
    expect(member.verify).toEqual({
      ok: true,
      complete: true,
      checked: null,
      boardEvents: 7,
      broken: null,
    });

    const admin = (await rewindAt(owner, ws, project.id, new Date())).json();
    expect(admin.range).toEqual({ fromSeq: expect.any(Number), toSeq: expect.any(Number) });
    expect(admin.snapshot.builtFromSeq).toBeGreaterThan(0);
    expect(admin.verify).toMatchObject({ checked: expect.any(Number), boardEvents: 7 });
    expect(member.issues).toEqual(admin.issues);
  });

  test('a break in another board’s event is named to an admin only; one in this board’s, to a member too', async () => {
    const { owner, ana, workspace, ws, project } = await world();
    const elsewhere = await eventWhere(workspace.id, sql`payload like ${'%Elsewhere%'}`);
    await alter(elsewhere.id, 'Elsewhere', 'Somewhere');

    const member = (await rewindAt(ana, ws, project.id, new Date())).json();
    expect(member.verify.ok).toBe(false);
    expect(member.verify.broken).toMatchObject({ seq: null, eventId: null, reason: 'altered' });
    expect(member.verify.broken.detail).not.toContain(String(elsewhere.seq));
    const admin = (await rewindAt(owner, ws, project.id, new Date())).json();
    expect(admin.verify.broken).toMatchObject({ seq: elsewhere.seq, eventId: elsewhere.id });

    // Put back, then change one of this board's own events.
    await alter(elsewhere.id, 'Somewhere', 'Elsewhere');
    const move = await eventWhere(workspace.id, sql`event_type = 'issue.status_changed'`);
    await alter(move.id, 'HIGH', 'URGENT');
    const ofBoard = (await rewindAt(ana, ws, project.id, new Date())).json();
    expect(ofBoard.verify.broken).toMatchObject({
      seq: move.seq,
      eventId: move.id,
      reason: 'altered',
    });
  });
});

describe('a long stretch of the trail', () => {
  test('only its newest events are checked, and the verdict says it is partial', async () => {
    const { workspace, project } = await world();
    const { db } = await getHarness();
    const board = { id: project.id, key: 'WEB', name: 'Web App' };
    // The trail's first event, changed: outside the newest few.
    const first = await eventWhere(workspace.id, sql`seq = 1`);
    await alter(first.id, '{', '{ ');

    const whole = await rewindBoardAt(db, workspace.id, board, new Date(), { auditReader: true });
    expect(whole.verify).toMatchObject({ ok: false, complete: true });
    expect(whole.range?.fromSeq).toBe(1);

    const capped = await rewindBoardAt(db, workspace.id, board, new Date(), {
      auditReader: true,
      verifyMax: 3,
    });
    expect(capped.range).toEqual({ fromSeq: capped.range!.toSeq - 2, toSeq: capped.range!.toSeq });
    // The newest three hold, and it says it did not check the rest.
    expect(capped.verify).toMatchObject({ ok: true, complete: false, checked: 3 });
  });
});
