import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  askSnapshotRebuild,
  BOARD_SNAPSHOT_REBUILD_JOB,
  boardSnapshots,
  buildBoardSnapshot,
  buildDailySnapshots,
  eventAt,
  jobs,
  nearestSnapshot,
  rebuildBoardSnapshots,
  replayBoardFrom,
} from '@robis/database';
import { and, eq, sql } from 'drizzle-orm';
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
 * Rewind's daily snapshots (R3): a board replayed up to the end of a day,
 * built by the worker's own database account, so a rewind goes on from it
 * rather than from the first event. A cache, never trusted over the chain:
 * going on from one gives the same board as replaying from the start, one
 * changed in the database is passed over (and its rebuild asked for), and
 * a stretch of the trail that does not verify gets none.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const today = () => new Date().toISOString().slice(0, 10);
const tomorrow = () => new Date(Date.now() + 86_400_000);
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);
const dayIn = (days: number) => inDays(days).toISOString().slice(0, 10);

/** Someone with database access hides every issue from the board's snapshots of these days. */
async function tamper(days?: string[]) {
  const { ownerDb } = await getHarness();
  const only = days ? sql` where day in ${days}` : sql``;
  await ownerDb.execute(
    sql`update board_snapshots set payload = jsonb_set(payload, '{issues}', '[]'::jsonb)${only}`,
  );
}

const pendingRebuilds = async () => {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select()
    .from(jobs)
    .where(and(eq(jobs.kind, BOARD_SNAPSHOT_REBUILD_JOB), eq(jobs.status, 'pending')));
};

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

async function world() {
  const owner = await createActor('Owner');
  const ana = await createActor('Ana');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, ana, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const project = await createProject(owner, workspace.id);
  const quiet = await createProject(owner, workspace.id, 'Quiet Board');
  const first = await fileIssue(owner, ws, project.id, { title: 'First', assigneeId: ana.id });
  const second = await fileIssue(owner, ws, project.id, { title: 'Second' });
  await patch(owner, ws, first.id, { status: 'IN_PROGRESS', priority: 'HIGH' });
  return { owner, ana, workspace, ws, project, quiet, first, second };
}

/** Later work, after a snapshot was taken. */
async function moreWork(owner: Actor, ws: string, projectId: string, first: { id: string }) {
  const third = await fileIssue(owner, ws, projectId, { title: 'Third' });
  await patch(owner, ws, first.id, { status: 'DONE', assigneeId: null });
  const gone = await request(`${ws}/issues/${third.id}`, { method: 'DELETE', actor: owner });
  expect(gone.statusCode).toBe(204);
  await fileIssue(owner, ws, projectId, { title: 'Fourth', priority: 'LOW' });
}

async function head(workspaceId: string) {
  const { db } = await getHarness();
  return (await eventAt(db, workspaceId, new Date(Date.now() + 1000)))!;
}

describe('a snapshot', () => {
  test('is built by the worker’s account, holds nobody’s id, and replaying on from it equals replaying from the first event', async () => {
    const { owner, ana, workspace, ws, project, first } = await world();
    const { db, workerDb, ownerDb } = await getHarness();
    const outcome = await buildBoardSnapshot(workerDb, {
      workspaceId: workspace.id,
      boardId: project.id,
      day: today(),
    });
    expect(outcome).toBe('built');
    const [row] = await ownerDb.select().from(boardSnapshots);
    expect(row).toMatchObject({ boardId: project.id, workspaceId: workspace.id, day: today() });
    expect(JSON.stringify(row!.payload)).not.toContain(ana.id);

    await moreWork(owner, ws, project.id, first);
    const end = await head(workspace.id);
    const { snapshot, use } = await nearestSnapshot(db, {
      workspaceId: workspace.id,
      boardId: project.id,
      throughSeq: end.seq,
    });
    expect(use).toBe('used');
    expect(snapshot!.builtFromSeq).toBe(row!.builtFromSeq);

    const fromSnapshot = await replayBoardFrom(db, {
      workspaceId: workspace.id,
      boardId: project.id,
      from: snapshot!.replay,
      throughSeq: end.seq,
    });
    const fromStart = await replayBoardFrom(db, {
      workspaceId: workspace.id,
      boardId: project.id,
      from: null,
      throughSeq: end.seq,
    });
    expect(fromSnapshot).toEqual(fromStart);
    expect(fromStart.issues.filter((issue) => !issue.gone)).toHaveLength(3);
  });

  test('a rewind through the route answers the same with a snapshot and without', async () => {
    const { owner, workspace, ws, project, first } = await world();
    const { workerDb, ownerDb } = await getHarness();
    await moreWork(owner, ws, project.id, first);
    const at = encodeURIComponent(new Date().toISOString());
    const read = async () =>
      (await request(`${ws}/projects/${project.id}/rewind?at=${at}`, { actor: owner })).json();

    const without = await read();
    expect(without.snapshot).toBeNull();
    await buildBoardSnapshot(workerDb, {
      workspaceId: workspace.id,
      boardId: project.id,
      day: today(),
    });
    const withOne = await read();
    expect(withOne.snapshot).toMatchObject({ day: today() });
    expect(withOne.issues).toEqual(without.issues);
    expect(withOne.knownFrom).toEqual(without.knownFrom);
    expect(withOne.verify.ok).toBe(true);
    expect(await ownerDb.select().from(boardSnapshots)).toHaveLength(1);
  });

  test('the daily scan builds one for each board that changed since its last, and a marker for a quiet one', async () => {
    const { owner, workspace, ws, project, quiet, first } = await world();
    const { workerDb, ownerDb } = await getHarness();
    // Run tomorrow, it builds today's: both boards had events (one only its making).
    const counts = await buildDailySnapshots(workerDb, tomorrow());
    expect(counts).toEqual({ built: 2, unchanged: 0, unverified: 0 });
    // Again: nothing more to build.
    expect((await buildDailySnapshots(workerDb, tomorrow())).built).toBe(0);

    await patch(owner, ws, first.id, { priority: 'LOW' });
    const next = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const build = (boardId: string) =>
      buildBoardSnapshot(workerDb, { workspaceId: workspace.id, boardId, day: next });
    expect(await build(project.id)).toBe('built');
    expect(await build(quiet.id)).toBe('unchanged');
    const rows = await ownerDb.select().from(boardSnapshots);
    const quietRows = rows.filter((row) => row.boardId === quiet.id);
    expect(quietRows.map((row) => [row.day, row.payload === null]).sort()).toEqual([
      [today(), false],
      [next, true],
    ]);
    expect(rows.filter((row) => row.boardId === project.id)).toHaveLength(2);
  });

  test('an idle board is looked at once a day: its marker keeps later scans from it, and a rewind goes on from its last snapshot', async () => {
    const { workspace, quiet } = await world();
    const { db, workerDb, ownerDb } = await getHarness();
    expect((await buildDailySnapshots(workerDb, tomorrow())).built).toBe(2);
    // The next day nothing changed on either board: a marker each.
    const later = inDays(2);
    expect(await buildDailySnapshots(workerDb, later)).toEqual({
      built: 0,
      unchanged: 2,
      unverified: 0,
    });
    // The scan runs every few hours: the markers keep it from both.
    expect(await buildDailySnapshots(workerDb, later)).toEqual({
      built: 0,
      unchanged: 0,
      unverified: 0,
    });
    const markers = await ownerDb
      .select()
      .from(boardSnapshots)
      .where(eq(boardSnapshots.day, dayIn(1)));
    expect(markers.map((row) => row.payload)).toEqual([null, null]);
    const { snapshot, use } = await nearestSnapshot(db, {
      workspaceId: workspace.id,
      boardId: quiet.id,
      throughSeq: (await head(workspace.id)).seq,
    });
    expect(use).toBe('used');
    expect(snapshot?.day).toBe(today());
  });
});

describe('never trusted over the chain', () => {
  test('one changed in the database is passed over, and its rebuild asked for once', async () => {
    const { owner, workspace, ws, project } = await world();
    const { workerDb, ownerDb } = await getHarness();
    await buildBoardSnapshot(workerDb, {
      workspaceId: workspace.id,
      boardId: project.id,
      day: today(),
    });
    await tamper();
    const at = encodeURIComponent(new Date().toISOString());
    for (const _ of [1, 2]) {
      const response = await request(`${ws}/projects/${project.id}/rewind?at=${at}`, {
        actor: owner,
      });
      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.snapshot).toBeNull();
      expect(body.issues.map((issue: { title: string }) => issue.title).sort()).toEqual([
        'First',
        'Second',
      ]);
    }
    const asked = await pendingRebuilds();
    expect(asked).toHaveLength(1);
    expect(JSON.parse(asked[0]!.payload)).toEqual({
      workspaceId: workspace.id,
      boardId: project.id,
    });

    // The rebuild throws it away and builds again from the first event.
    expect(
      await rebuildBoardSnapshots(
        workerDb,
        { workspaceId: workspace.id, boardId: project.id },
        tomorrow(),
      ),
    ).toEqual({ built: 1, unchanged: 0, unverified: 0 });
    expect(await ownerDb.select().from(boardSnapshots)).toHaveLength(1);
    const after = await request(`${ws}/projects/${project.id}/rewind?at=${at}`, { actor: owner });
    expect(after.json().snapshot).toMatchObject({ day: today() });
  });

  test('one whose event was changed since is passed over', async () => {
    const { workspace, project } = await world();
    const { db, workerDb, ownerDb } = await getHarness();
    await buildBoardSnapshot(workerDb, {
      workspaceId: workspace.id,
      boardId: project.id,
      day: today(),
    });
    const [row] = await ownerDb.select().from(boardSnapshots);
    await ownerDb.transaction(async (tx) => {
      await tx.execute(sql`alter table audit_events disable trigger audit_events_append_only`);
      await tx.execute(
        sql`update audit_events set payload = '{"forged":true}'
             where workspace_id = ${workspace.id} and seq = ${row!.builtFromSeq}`,
      );
      await tx.execute(sql`alter table audit_events enable trigger audit_events_append_only`);
    });
    const end = await head(workspace.id);
    const { snapshot, use } = await nearestSnapshot(db, {
      workspaceId: workspace.id,
      boardId: project.id,
      throughSeq: end.seq,
    });
    expect(use).toBe('rejected');
    expect(snapshot).toBeNull();
  });

  test('a stretch of the trail that does not verify gets no snapshot', async () => {
    const { workspace, project } = await world();
    const { workerDb, ownerDb } = await getHarness();
    await ownerDb.transaction(async (tx) => {
      await tx.execute(sql`alter table audit_events disable trigger audit_events_append_only`);
      await tx.execute(
        sql`update audit_events set payload = '{"forged":true}'
             where workspace_id = ${workspace.id} and seq = 2`,
      );
      await tx.execute(sql`alter table audit_events enable trigger audit_events_append_only`);
    });
    expect(
      await buildBoardSnapshot(workerDb, {
        workspaceId: workspace.id,
        boardId: project.id,
        day: today(),
      }),
    ).toBe('unverified');
    expect(await ownerDb.select().from(boardSnapshots)).toHaveLength(0);
  });
});

describe('rebuilding', () => {
  test('throws away and builds again only the days that fail their checks; the rest are kept', async () => {
    const { owner, workspace, ws, project, first } = await world();
    const { db, workerDb, ownerDb } = await getHarness();
    const board = { workspaceId: workspace.id, boardId: project.id };
    expect(await buildBoardSnapshot(workerDb, { ...board, day: today() })).toBe('built');
    await moreWork(owner, ws, project.id, first);
    expect(await buildBoardSnapshot(workerDb, { ...board, day: dayIn(1) })).toBe('built');
    const before = await ownerDb.select().from(boardSnapshots);
    const kept = before.find((row) => row.day === today())!;
    await tamper([dayIn(1)]);

    // Run the day after: yesterday's is the one that fails.
    const counts = await rebuildBoardSnapshots(workerDb, board, inDays(2));
    expect(counts).toEqual({ built: 1, unchanged: 0, unverified: 0 });
    const after = await ownerDb.select().from(boardSnapshots);
    expect(after).toHaveLength(2);
    expect(after.find((row) => row.day === today())).toEqual(kept);
    const end = await head(workspace.id);
    const { snapshot, use } = await nearestSnapshot(db, { ...board, throughSeq: end.seq });
    expect(use).toBe('used');
    expect(snapshot?.day).toBe(dayIn(1));
    expect(snapshot?.replay).toEqual(
      await replayBoardFrom(db, { ...board, from: null, throughSeq: end.seq }),
    );
  });

  test('readers at once ask for one rebuild', async () => {
    const { workspace, project } = await world();
    const { db } = await getHarness();
    const job = { workspaceId: workspace.id, boardId: project.id };
    const asks = await Promise.all([1, 2, 3, 4, 5].map(() => askSnapshotRebuild(db, job)));
    expect(asks.sort()).toEqual([
      'already_queued',
      'already_queued',
      'already_queued',
      'already_queued',
      'queued',
    ]);
    expect(await pendingRebuilds()).toHaveLength(1);
  });

  test('a board is asked to be rebuilt at most once an hour, even after the rebuild ran', async () => {
    const { owner, workspace, ws, project } = await world();
    const { workerDb, ownerDb } = await getHarness();
    await buildBoardSnapshot(workerDb, {
      workspaceId: workspace.id,
      boardId: project.id,
      day: today(),
    });
    await tamper();
    const at = encodeURIComponent(new Date().toISOString());
    const rewind = () => request(`${ws}/projects/${project.id}/rewind?at=${at}`, { actor: owner });
    expect((await rewind()).statusCode).toBe(200);
    expect(await pendingRebuilds()).toHaveLength(1);
    // The worker ran it and the snapshot fails again (say the key went):
    // the next rewind still answers, but asks for no rebuild this hour.
    await ownerDb.delete(jobs).where(eq(jobs.kind, BOARD_SNAPSHOT_REBUILD_JOB));
    const again = await rewind();
    expect(again.statusCode).toBe(200);
    expect(again.json().snapshot).toBeNull();
    expect(await pendingRebuilds()).toHaveLength(0);
  });
});
