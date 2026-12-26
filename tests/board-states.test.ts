import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, issues } from '@robis/database';
import { BOARD_STATES_MAX } from '@robis/shared';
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
 * A board's own statuses: each inside one of the five, added, renamed,
 * recoloured, ordered and deleted by whoever may set the board's rules,
 * read by anyone who may read the board. Putting an issue in one sets its
 * category too; one from another board or workspace is refused; deleting
 * one puts its issues in their category's own status.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type State = {
  id: string;
  projectId: string;
  category: string;
  name: string;
  colour: string;
  position: number;
  issues: number;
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
  request(`${ws}/projects/${projectId}/states`, { method: 'POST', actor, payload });

async function made(actor: Actor, ws: string, projectId: string, payload: object) {
  const answer = await add(actor, ws, projectId, payload);
  expect(answer.statusCode).toBe(201);
  return answer.json<{ state: State }>().state;
}

const listOf = async (actor: Actor, ws: string, projectId: string) =>
  (await request(`${ws}/projects/${projectId}/states`, { actor })).json<{ states: State[] }>()
    .states;

const patch = (actor: Actor, ws: string, issueId: string, payload: object) =>
  request(`${ws}/issues/${issueId}`, { method: 'PATCH', actor, payload });

async function stored(issueId: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .select({ status: issues.status, stateId: issues.stateId })
    .from(issues)
    .where(eq(issues.id, issueId));
  return row;
}

async function trailOf(workspaceId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ type: auditEvents.eventType, payload: auditEvents.payload })
    .from(auditEvents)
    .where(eq(auditEvents.workspaceId, workspaceId));
  return rows.map((row) => ({ type: row.type, payload: JSON.parse(row.payload) }));
}

describe('a board’s own statuses', () => {
  test('add, rename, recolour and delete them, each recorded', async () => {
    const { owner, workspace, project, ws } = await board();
    const design = await made(owner, ws, project.id, {
      category: 'IN_PROGRESS',
      name: '  In design ',
      colour: 'violet',
    });
    expect(design).toMatchObject({
      projectId: project.id,
      category: 'IN_PROGRESS',
      name: 'In design',
      colour: 'violet',
      position: 0,
      issues: 0,
    });
    const waiting = await made(owner, ws, project.id, {
      category: 'IN_REVIEW',
      name: 'Waiting on client',
      colour: 'amber',
    });
    const wontFix = await made(owner, ws, project.id, {
      category: 'CANCELED',
      name: 'Won’t fix',
      colour: 'slate',
    });
    // By category in the order of the five.
    expect((await listOf(owner, ws, project.id)).map((s) => s.id)).toEqual([
      design.id,
      waiting.id,
      wontFix.id,
    ]);

    // A name is the board's once, whatever its case.
    const again = await add(owner, ws, project.id, {
      category: 'TODO',
      name: 'IN DESIGN',
      colour: 'sky',
    });
    expect(again.statusCode).toBe(409);
    expect(again.json<{ error: string }>().error).toBe('state_exists');
    expect(
      (await add(owner, ws, project.id, { category: 'TODO', name: '   ', colour: 'sky' }))
        .statusCode,
    ).toBe(400);

    const renamed = await request(`${ws}/states/${design.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { name: 'Designing', colour: 'rose' },
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json<{ state: State }>().state).toMatchObject({
      name: 'Designing',
      colour: 'rose',
      category: 'IN_PROGRESS',
    });
    // Its category is not something to change.
    const recategorised = await request(`${ws}/states/${design.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { category: 'DONE' },
    });
    expect(recategorised.statusCode).toBe(400);

    const gone = await request(`${ws}/states/${waiting.id}`, { method: 'DELETE', actor: owner });
    expect(gone.statusCode).toBe(204);
    expect((await listOf(owner, ws, project.id)).map((s) => s.name)).toEqual([
      'Designing',
      'Won’t fix',
    ]);

    const trail = await trailOf(workspace.id);
    const types = trail.map((e) => e.type);
    expect(types).toContain('board_state.created');
    expect(types).toContain('board_state.deleted');
    expect(trail.find((e) => e.type === 'board_state.updated')?.payload).toMatchObject({
      name: 'Designing',
      from: 'In design',
    });
    expect(trail.find((e) => e.type === 'board_state.deleted')?.payload).toMatchObject({
      name: 'Waiting on client',
      category: 'IN_REVIEW',
    });
  });

  test('ordered within their category: every one, each once, or nothing changes', async () => {
    const { owner, project, ws } = await board();
    const a = await made(owner, ws, project.id, { category: 'TODO', name: 'Ideas', colour: 'sky' });
    const b = await made(owner, ws, project.id, { category: 'TODO', name: 'Ready', colour: 'sky' });
    const other = await made(owner, ws, project.id, {
      category: 'DONE',
      name: 'Shipped',
      colour: 'emerald',
    });
    const order = `${ws}/projects/${project.id}/states/order`;
    const moved = await request(order, {
      method: 'PUT',
      actor: owner,
      payload: { category: 'TODO', stateIds: [b.id, a.id] },
    });
    expect(moved.statusCode).toBe(200);
    expect(moved.json<{ states: State[] }>().states.map((s) => s.name)).toEqual([
      'Ready',
      'Ideas',
      'Shipped',
    ]);
    // Another category's, or one left out, is refused whole.
    const mixed = await request(order, {
      method: 'PUT',
      actor: owner,
      payload: { category: 'TODO', stateIds: [b.id, a.id, other.id] },
    });
    expect(mixed.statusCode).toBe(409);
    expect(mixed.json<{ error: string }>().error).toBe('stale_order');
    expect(
      (
        await request(order, {
          method: 'PUT',
          actor: owner,
          payload: { category: 'TODO', stateIds: [a.id] },
        })
      ).statusCode,
    ).toBe(409);
  });

  test(`a board keeps at most ${BOARD_STATES_MAX} of its own`, async () => {
    const { owner, project, ws } = await board();
    for (let n = 0; n < BOARD_STATES_MAX; n++) {
      await made(owner, ws, project.id, { category: 'TODO', name: `Step ${n}`, colour: 'sky' });
    }
    const over = await add(owner, ws, project.id, {
      category: 'DONE',
      name: 'One more',
      colour: 'sky',
    });
    expect(over.statusCode).toBe(409);
    expect(over.json<{ error: string }>().error).toBe('too_many');
  });

  test('putting an issue in one sets its category; a plain move takes it back to the category’s own', async () => {
    const { owner, workspace, project, ws, file } = await board();
    const design = await made(owner, ws, project.id, {
      category: 'IN_PROGRESS',
      name: 'In design',
      colour: 'violet',
    });
    const shipped = await made(owner, ws, project.id, {
      category: 'DONE',
      name: 'Shipped',
      colour: 'emerald',
    });
    const issue = await file('Draw the screens');

    const into = await patch(owner, ws, issue.id, { stateId: design.id });
    expect(into.statusCode).toBe(200);
    expect(into.json<{ issue: { status: string; stateId: string } }>().issue).toMatchObject({
      status: 'IN_PROGRESS',
      stateId: design.id,
    });
    expect(await stored(issue.id)).toEqual({ status: 'IN_PROGRESS', stateId: design.id });

    // The list and the issue say which, for the board and the offline copy.
    const listed = (await request(`${ws}/projects/${project.id}/issues`, { actor: owner })).json<{
      issues: { id: string; stateId: string | null }[];
    }>().issues;
    expect(listed.find((i) => i.id === issue.id)?.stateId).toBe(design.id);
    expect(
      (await request(`${ws}/issues/${issue.id}`, { actor: owner })).json<{
        issue: { stateId: string | null };
      }>().issue.stateId,
    ).toBe(design.id);
    expect((await listOf(owner, ws, project.id)).find((s) => s.id === design.id)?.issues).toBe(1);

    // A category given with it must be its own.
    const mismatch = await patch(owner, ws, issue.id, { status: 'TODO', stateId: shipped.id });
    expect(mismatch.statusCode).toBe(400);
    expect(mismatch.json<{ error: string }>().error).toBe('state_category');
    expect(await stored(issue.id)).toEqual({ status: 'IN_PROGRESS', stateId: design.id });

    // The same category, other fields: it stays where it is.
    await patch(owner, ws, issue.id, { status: 'IN_PROGRESS', priority: 'HIGH' });
    expect(await stored(issue.id)).toEqual({ status: 'IN_PROGRESS', stateId: design.id });

    // Another category alone: that category's own.
    await patch(owner, ws, issue.id, { status: 'IN_REVIEW' });
    expect(await stored(issue.id)).toEqual({ status: 'IN_REVIEW', stateId: null });

    // Into done's own and back out to In progress's own, by name null.
    await patch(owner, ws, issue.id, { stateId: shipped.id });
    expect(await stored(issue.id)).toEqual({ status: 'DONE', stateId: shipped.id });
    await patch(owner, ws, issue.id, { stateId: null });
    expect(await stored(issue.id)).toEqual({ status: 'DONE', stateId: null });

    // Its history names the status it went into.
    const trail = await trailOf(workspace.id);
    const moves = trail.filter((e) => e.payload.state === 'In design');
    expect(moves.map((e) => e.type)).toContain('issue.status_changed');
    const history = (await request(`${ws}/issues/${issue.id}/history`, { actor: owner })).json<{
      changes: { eventType: string; state: string | null; to: string | null }[];
    }>().changes;
    expect(history.some((c) => c.state === 'In design' && c.to === 'IN_PROGRESS')).toBe(true);
    expect(history.some((c) => c.state === 'Shipped' && c.to === 'DONE')).toBe(true);
  });

  test('a status of another board, or another workspace, is refused', async () => {
    const { owner, workspace, project, ws, file } = await board();
    const issue = await file('Here');
    const otherBoard = await createProject(owner, workspace.id, 'App');
    const elsewhere = await made(owner, ws, otherBoard.id, {
      category: 'IN_PROGRESS',
      name: 'Elsewhere',
      colour: 'sky',
    });
    const refused = await patch(owner, ws, issue.id, { stateId: elsewhere.id });
    expect(refused.statusCode).toBe(400);
    expect(refused.json<{ error: string }>().error).toBe('bad_state');
    expect(await stored(issue.id)).toEqual({ status: 'TODO', stateId: null });

    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    const theirBoard = await createProject(stranger, theirs.id);
    const theirState = await made(stranger, `/workspaces/${theirs.id}`, theirBoard.id, {
      category: 'DONE',
      name: 'Theirs',
      colour: 'rose',
    });
    expect((await patch(owner, ws, issue.id, { stateId: theirState.id })).statusCode).toBe(400);
    // Nor seen, changed or deleted through this workspace.
    expect((await listOf(owner, ws, project.id)).map((s) => s.id)).not.toContain(theirState.id);
    expect(
      (
        await request(`${ws}/states/${theirState.id}`, {
          method: 'PATCH',
          actor: owner,
          payload: { name: 'Mine now' },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (await request(`${ws}/states/${theirState.id}`, { method: 'DELETE', actor: owner }))
        .statusCode,
    ).toBe(404);
    expect(
      (await request(`${ws}/projects/${theirBoard.id}/states`, { actor: owner })).statusCode,
    ).toBe(404);
    expect(
      (await listOf(stranger, `/workspaces/${theirs.id}`, theirBoard.id)).map((s) => s.name),
    ).toEqual(['Theirs']);
  });

  test('deleting one puts its issues in their category’s own status', async () => {
    const { owner, project, ws, file } = await board();
    const waiting = await made(owner, ws, project.id, {
      category: 'IN_REVIEW',
      name: 'Waiting on client',
      colour: 'amber',
    });
    const first = await file('First');
    const second = await file('Second');
    await patch(owner, ws, first.id, { stateId: waiting.id });
    await patch(owner, ws, second.id, { stateId: waiting.id });

    const gone = await request(`${ws}/states/${waiting.id}`, { method: 'DELETE', actor: owner });
    expect(gone.statusCode).toBe(204);
    expect(await stored(first.id)).toEqual({ status: 'IN_REVIEW', stateId: null });
    expect(await stored(second.id)).toEqual({ status: 'IN_REVIEW', stateId: null });
    expect(
      (await request(`${ws}/states/${waiting.id}`, { method: 'DELETE', actor: owner })).statusCode,
    ).toBe(404);
  });

  test('a guest reads them but cannot manage them, nor move an issue into one', async () => {
    const { owner, workspace, project, ws, file } = await board();
    const design = await made(owner, ws, project.id, {
      category: 'IN_PROGRESS',
      name: 'In design',
      colour: 'violet',
    });
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await listOf(guest, ws, project.id)).map((s) => s.name)).toEqual(['In design']);
    expect(
      (await add(guest, ws, project.id, { category: 'TODO', name: 'Mine', colour: 'sky' }))
        .statusCode,
    ).toBe(403);
    expect(
      (
        await request(`${ws}/states/${design.id}`, {
          method: 'PATCH',
          actor: guest,
          payload: { name: 'Renamed' },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await request(`${ws}/states/${design.id}`, { method: 'DELETE', actor: guest })).statusCode,
    ).toBe(403);
    // Nor move an issue into one, as a guest edits no issue.
    const issue = await file('Guarded');
    expect((await patch(guest, ws, issue.id, { stateId: design.id })).statusCode).toBe(403);
    expect(await stored(issue.id)).toEqual({ status: 'TODO', stateId: null });
  });
});
