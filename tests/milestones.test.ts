import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, issues, milestones } from '@robis/database';
import { MILESTONES_PER_BOARD } from '@robis/shared';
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
 * Milestones: named points a board's work is heading for. Added, renamed,
 * moved and ordered by members, read by guests, deleted by whoever may
 * manage the board; each counts its issues done of all, the cancelled
 * left out; an issue goes under one of its own board's only; deleting one
 * leaves its issues on the board in no milestone; and another workspace
 * neither sees nor touches them.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Milestone = {
  id: string;
  projectId: string;
  name: string;
  targetOn: string | null;
  position: number;
  total: number;
  done: number;
  open: number;
  doneShare: number;
};

async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const file = async (title: string, projectId = project.id) =>
    (
      await request(`${ws}/projects/${projectId}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title },
      })
    ).json().issue as { id: string };
  return { owner, workspace, project, ws, file };
}

const add = (actor: Actor, ws: string, projectId: string, payload: object) =>
  request(`${ws}/projects/${projectId}/milestones`, { method: 'POST', actor, payload });

const listOf = async (actor: Actor, ws: string, projectId: string) =>
  (await request(`${ws}/projects/${projectId}/milestones`, { actor })).json<{
    milestones: Milestone[];
  }>().milestones;

const put = (actor: Actor, ws: string, issueId: string, milestoneId: string | null) =>
  request(`${ws}/issues/${issueId}`, { method: 'PATCH', actor, payload: { milestoneId } });

const move = (actor: Actor, ws: string, issueId: string, status: string) =>
  request(`${ws}/issues/${issueId}`, { method: 'PATCH', actor, payload: { status } });

async function made(actor: Actor, ws: string, projectId: string, payload: object) {
  const answer = await add(actor, ws, projectId, payload);
  expect(answer.statusCode).toBe(201);
  return answer.json<{ milestone: Milestone }>().milestone;
}

describe('milestones', () => {
  test('add them in order, each counting its issues done of all, the cancelled left out', async () => {
    const { owner, project, ws, file } = await board();
    const beta = await made(owner, ws, project.id, { name: '  Beta ', targetOn: '2027-01-15' });
    expect(beta).toMatchObject({
      name: 'Beta',
      targetOn: '2027-01-15',
      position: 0,
      total: 0,
      done: 0,
      open: 0,
      doneShare: 0,
    });
    const launch = await made(owner, ws, project.id, { name: 'Launch' });
    expect(launch).toMatchObject({ targetOn: null, position: 1 });

    const issued: { id: string }[] = [];
    // One at a time, as a person files them.
    for (const title of ['One', 'Two', 'Three', 'Four', 'Five']) issued.push(await file(title));
    for (const issue of issued) {
      expect((await put(owner, ws, issue.id, beta.id)).statusCode).toBe(200);
    }
    await move(owner, ws, issued[0]!.id, 'DONE');
    await move(owner, ws, issued[1]!.id, 'DONE');
    await move(owner, ws, issued[2]!.id, 'CANCELED');
    await move(owner, ws, issued[3]!.id, 'IN_PROGRESS');

    const [first, second] = await listOf(owner, ws, project.id);
    expect(first).toMatchObject({ id: beta.id, total: 4, done: 2, open: 2, doneShare: 50 });
    expect(second).toMatchObject({ id: launch.id, total: 0, done: 0 });

    // The issue answers say which milestone each is under.
    const page = (await request(`${ws}/projects/${project.id}/issues`, { actor: owner })).json<{
      issues: { id: string; milestoneId: string | null }[];
    }>();
    expect(page.issues.every((issue) => issue.milestoneId === beta.id)).toBe(true);
    const one = (await request(`${ws}/issues/${issued[0]!.id}`, { actor: owner })).json<{
      issue: { milestoneId: string | null };
    }>();
    expect(one.issue.milestoneId).toBe(beta.id);

    // The board narrows to one milestone, or to none.
    const other = await file('Unplanned');
    const only = (
      await request(`${ws}/projects/${project.id}/issues?milestoneId=${beta.id}`, { actor: owner })
    ).json<{ issues: { id: string }[] }>().issues;
    expect(only).toHaveLength(5);
    const none = (
      await request(`${ws}/projects/${project.id}/issues?milestoneId=none`, { actor: owner })
    ).json<{ issues: { id: string }[] }>().issues;
    expect(none.map((issue) => issue.id)).toEqual([other.id]);

    // And null takes an issue out of it again.
    expect((await put(owner, ws, issued[4]!.id, null)).statusCode).toBe(200);
    expect((await listOf(owner, ws, project.id))[0]).toMatchObject({ total: 3, done: 2 });
  });

  test('rename one, move its day or clear it; an empty change is refused', async () => {
    const { owner, workspace, project, ws } = await board();
    const beta = await made(owner, ws, project.id, { name: 'Beta' });
    const path = `${ws}/milestones/${beta.id}`;

    const renamed = await request(path, {
      method: 'PATCH',
      actor: owner,
      payload: { name: 'Public beta', targetOn: '2027-02-01' },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json<{ milestone: Milestone }>().milestone).toMatchObject({
      name: 'Public beta',
      targetOn: '2027-02-01',
    });
    const cleared = await request(path, {
      method: 'PATCH',
      actor: owner,
      payload: { targetOn: null },
    });
    expect(cleared.json<{ milestone: Milestone }>().milestone.targetOn).toBeNull();
    expect((await request(path, { method: 'PATCH', actor: owner, payload: {} })).statusCode).toBe(
      400,
    );
    expect(
      (await request(path, { method: 'PATCH', actor: owner, payload: { name: '   ' } })).statusCode,
    ).toBe(400);

    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ type: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, workspace.id));
    const types = trail.map((row) => row.type);
    expect(types).toContain('milestone.created');
    expect(types).toContain('milestone.updated');
    expect(
      JSON.parse(trail.find((row) => row.type === 'milestone.updated')?.payload ?? 'null'),
    ).toMatchObject({
      name: 'Public beta',
      from: 'Beta',
    });
  });

  test('put them in a new order: every one, each once, or nothing changes', async () => {
    const { owner, workspace, project, ws } = await board();
    const a = await made(owner, ws, project.id, { name: 'Alpha' });
    const b = await made(owner, ws, project.id, { name: 'Beta' });
    const c = await made(owner, ws, project.id, { name: 'Launch' });
    const order = `${ws}/projects/${project.id}/milestones/order`;

    const moved = await request(order, {
      method: 'PUT',
      actor: owner,
      payload: { milestoneIds: [c.id, a.id, b.id] },
    });
    expect(moved.statusCode).toBe(200);
    expect(moved.json<{ milestones: Milestone[] }>().milestones.map((m) => m.name)).toEqual([
      'Launch',
      'Alpha',
      'Beta',
    ]);
    expect((await listOf(owner, ws, project.id)).map((m) => m.name)).toEqual([
      'Launch',
      'Alpha',
      'Beta',
    ]);

    // One left out, or one from another board, is refused whole.
    const short = await request(order, {
      method: 'PUT',
      actor: owner,
      payload: { milestoneIds: [a.id, b.id] },
    });
    expect(short.statusCode).toBe(409);
    expect(short.json<{ error: string }>().error).toBe('stale_order');
    const otherBoard = await createProject(owner, workspace.id, 'App');
    const elsewhere = await made(owner, ws, otherBoard.id, { name: 'Elsewhere' });
    const mixed = await request(order, {
      method: 'PUT',
      actor: owner,
      payload: { milestoneIds: [a.id, b.id, elsewhere.id] },
    });
    expect(mixed.statusCode).toBe(409);
    const twice = await request(order, {
      method: 'PUT',
      actor: owner,
      payload: { milestoneIds: [a.id, a.id, b.id] },
    });
    expect(twice.statusCode).toBe(400);
    expect((await listOf(owner, ws, project.id)).map((m) => m.name)).toEqual([
      'Launch',
      'Alpha',
      'Beta',
    ]);

    // A new one goes last.
    const d = await made(owner, ws, project.id, { name: 'GA' });
    expect((await listOf(owner, ws, project.id)).at(-1)?.id).toBe(d.id);
  });

  test('deleting one leaves its issues on the board, in no milestone', async () => {
    const { owner, workspace, project, ws, file } = await board();
    const beta = await made(owner, ws, project.id, { name: 'Beta' });
    const issue = await file('Under it');
    await put(owner, ws, issue.id, beta.id);

    const gone = await request(`${ws}/milestones/${beta.id}`, { method: 'DELETE', actor: owner });
    expect(gone.statusCode).toBe(204);
    expect(await listOf(owner, ws, project.id)).toEqual([]);

    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select({ milestoneId: issues.milestoneId })
      .from(issues)
      .where(eq(issues.id, issue.id));
    expect(row).toEqual({ milestoneId: null });
    const trail = await ownerDb
      .select({ type: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, workspace.id));
    expect(
      JSON.parse(trail.find((e) => e.type === 'milestone.deleted')?.payload ?? 'null'),
    ).toMatchObject({
      name: 'Beta',
    });
    expect(
      (await request(`${ws}/milestones/${beta.id}`, { method: 'DELETE', actor: owner })).statusCode,
    ).toBe(404);
  });

  test('an issue goes under its own board’s milestone only', async () => {
    const { owner, workspace, project, ws, file } = await board();
    const app = await createProject(owner, workspace.id, 'App');
    const elsewhere = await made(owner, ws, app.id, { name: 'App beta' });
    const issue = await file('On Web');

    const refused = await put(owner, ws, issue.id, elsewhere.id);
    expect(refused.statusCode).toBe(400);
    expect(refused.json<{ error: string }>().error).toBe('bad_milestone');
    const unknown = await put(owner, ws, issue.id, '00000000-0000-4000-8000-000000000000');
    expect(unknown.statusCode).toBe(400);

    // A saved view cannot name another board's milestone either.
    const view = await request(`${ws}/projects/${project.id}/views`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Probe', filter: { milestoneId: elsewhere.id } },
    });
    expect(view.json<{ error: string }>().error).toBe('bad_filter');
  });

  test('a guest may look; a member may plan; deleting is for whoever may manage the board', async () => {
    const { owner, workspace, project, ws } = await board();
    const beta = await made(owner, ws, project.id, { name: 'Beta' });
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    const path = `${ws}/milestones/${beta.id}`;
    const order = `${ws}/projects/${project.id}/milestones/order`;

    expect(
      (await request(`${ws}/projects/${project.id}/milestones`, { actor: guest })).statusCode,
    ).toBe(200);
    expect((await add(guest, ws, project.id, { name: 'Mine' })).statusCode).toBe(403);
    expect(
      (await request(path, { method: 'PATCH', actor: guest, payload: { name: 'Renamed' } }))
        .statusCode,
    ).toBe(403);
    expect(
      (
        await request(order, {
          method: 'PUT',
          actor: guest,
          payload: { milestoneIds: [beta.id] },
        })
      ).statusCode,
    ).toBe(403);
    expect((await request(path, { method: 'DELETE', actor: guest })).statusCode).toBe(403);

    const member = await createActor('Member');
    await addMember(owner, workspace.id, member, 'MEMBER');
    const theirs = await made(member, ws, project.id, { name: 'Theirs' });
    expect(
      (await request(path, { method: 'PATCH', actor: member, payload: { targetOn: '2027-05-01' } }))
        .statusCode,
    ).toBe(200);
    expect(
      (await request(`${ws}/milestones/${theirs.id}`, { method: 'DELETE', actor: member }))
        .statusCode,
    ).toBe(204);

    const admin = await createActor('Admin');
    await addMember(owner, workspace.id, admin, 'ADMIN');
    expect((await request(path, { method: 'DELETE', actor: admin })).statusCode).toBe(204);
  });

  test('another workspace neither sees nor touches them', async () => {
    const { owner, project, ws, file } = await board();
    const beta = await made(owner, ws, project.id, { name: 'Beta' });
    const issue = await file('Ours');

    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Elsewhere');
    const theirBoard = await createProject(stranger, theirs.id, 'Theirs');
    const tws = `/workspaces/${theirs.id}`;

    // Through their own workspace, ours is not found.
    expect(
      (await request(`${tws}/projects/${project.id}/milestones`, { actor: stranger })).statusCode,
    ).toBe(404);
    expect(
      (
        await request(`${tws}/milestones/${beta.id}`, {
          method: 'PATCH',
          actor: stranger,
          payload: { name: 'Taken' },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (await request(`${tws}/milestones/${beta.id}`, { method: 'DELETE', actor: stranger }))
        .statusCode,
    ).toBe(404);
    // And through ours, not a member.
    expect(
      (await request(`${ws}/projects/${project.id}/milestones`, { actor: stranger })).statusCode,
    ).toBe(404);

    // Their milestone cannot be put on our issue.
    const foreign = await made(stranger, tws, theirBoard.id, { name: 'Foreign' });
    expect((await put(owner, ws, issue.id, foreign.id)).statusCode).toBe(400);

    const { ownerDb } = await getHarness();
    const [kept] = await ownerDb
      .select({ name: milestones.name })
      .from(milestones)
      .where(eq(milestones.id, beta.id));
    expect(kept).toEqual({ name: 'Beta' });
  });

  test('a board keeps at most the limit', async () => {
    const { owner, workspace, project, ws } = await board();
    const { ownerDb } = await getHarness();
    await ownerDb.insert(milestones).values(
      Array.from({ length: MILESTONES_PER_BOARD }, (_, n) => ({
        workspaceId: workspace.id,
        projectId: project.id,
        name: `Step ${n}`,
        position: n,
      })),
    );
    const full = await add(owner, ws, project.id, { name: 'One too many' });
    expect(full.statusCode).toBe(409);
    expect(full.json<{ error: string }>().error).toBe('too_many');
  });
});
