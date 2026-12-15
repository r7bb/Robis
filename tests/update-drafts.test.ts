import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { prepareWeeklyDrafts } from '@robis/api/update-drafts-weekly';
import { projectUpdateDrafts, users } from '@robis/database';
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
 * Weekly status drafts: a board's week written out from its issues, with
 * a suggested health, never posted until someone who may write updates
 * edits and approves it; then it is an ordinary update that says who
 * approved it. Discarded drafts are not written again that week.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;
const day = (offset: number) => new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);

type Draft = {
  id: string;
  health: string;
  reason: string;
  body: string;
  counts: { shipped: number; slipped: number; blocked: number; started: number };
  preparedByName: string | null;
};

async function team() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const project = await createProject(owner, workspace.id, 'Web');
  const ws = `/workspaces/${workspace.id}`;
  const file = async (title: string, extra: Record<string, unknown> = {}) =>
    (
      await request(`${ws}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title, ...extra },
      })
    ).json().issue as { id: string; key: string };
  const move = (issueId: string, status: string) =>
    request(`${ws}/issues/${issueId}`, { method: 'PATCH', actor: owner, payload: { status } });
  return { owner, member, guest, workspace, project, ws, file, move };
}

const prepare = (actor: Actor, ws: string, projectId: string) =>
  request(`${ws}/projects/${projectId}/update-draft`, {
    method: 'POST',
    actor,
    payload: { today: day(0) },
  });
const current = async (actor: Actor, ws: string, projectId: string) =>
  (await request(`${ws}/projects/${projectId}/update-draft`, { actor })).json()
    .draft as Draft | null;

describe('a draft asked for', () => {
  test('written from the week, edited, approved and posted with who approved it', async () => {
    const { member, guest, project, ws, file, move } = await team();
    const shipped = await file('Fix login');
    await move(shipped.id, 'DONE');
    const started = await file('Build payments');
    await move(started.id, 'IN_PROGRESS');
    const late = await file('Send the invoices', { dueOn: day(-2) });
    const held = await file('Ship pricing');
    const blocker = await file('Agree prices');
    await request(`${ws}/issues/${held.id}/blocked-by`, {
      method: 'POST',
      actor: member,
      payload: { blockerId: blocker.id },
    });

    const made = await prepare(member, ws, project.id);
    expect(made.statusCode).toBe(201);
    const draft = made.json().draft as Draft;
    expect(draft.counts).toEqual({ shipped: 1, slipped: 1, blocked: 1, started: 1 });
    expect(draft.health).toBe('at_risk');
    expect(draft.reason).toBe(
      '1 issue slipped past its due day and 1 is blocked, against 1 shipped.',
    );
    expect(draft.preparedByName).toBe('Member');
    for (const issue of [shipped, started, late, held]) expect(draft.body).toContain(issue.key);
    // Nothing is posted by drafting.
    const before = (await request(`${ws}/projects/${project.id}/updates`, { actor: guest })).json();
    expect(before.updates).toEqual([]);
    expect((await current(member, ws, project.id))?.id).toBe(draft.id);

    // Asked for again, the one waiting is written over, not doubled.
    const again = (await prepare(member, ws, project.id)).json().draft as Draft;
    expect(again.id).toBe(draft.id);

    const approved = await request(`${ws}/update-drafts/${draft.id}/approve`, {
      method: 'POST',
      actor: member,
      payload: { health: 'on_track', body: 'Payments started; invoices are a day behind.' },
    });
    expect(approved.statusCode).toBe(201);
    expect(approved.json().update).toMatchObject({
      health: 'on_track',
      authorName: 'Member',
      approvedByName: 'Member',
    });

    const listed = (await request(`${ws}/projects/${project.id}/updates`, { actor: guest })).json();
    expect(listed.updates).toHaveLength(1);
    expect(listed.updates[0]).toMatchObject({
      body: 'Payments started; invoices are a day behind.',
      approvedByName: 'Member',
    });
    const feed = (await request(`${ws}/project-updates/latest`, { actor: guest })).json();
    expect(feed.updates[0]).toMatchObject({ projectId: project.id, approvedByName: 'Member' });
    expect(await current(member, ws, project.id)).toBeNull();

    // Decided once: a second approval finds nothing waiting.
    const twice = await request(`${ws}/update-drafts/${draft.id}/approve`, {
      method: 'POST',
      actor: member,
      payload: { health: 'on_track', body: 'Again' },
    });
    expect(twice.statusCode).toBe(404);
  });

  test('an update written by hand says no one approved it', async () => {
    const { member, project, ws } = await team();
    await request(`${ws}/projects/${project.id}/updates`, {
      method: 'POST',
      actor: member,
      payload: { health: 'on_track', body: 'By hand' },
    });
    const listed = (
      await request(`${ws}/projects/${project.id}/updates`, { actor: member })
    ).json();
    expect(listed.updates[0]).toMatchObject({ body: 'By hand', approvedByName: null });
  });

  test('a board archived since its draft was written takes no update', async () => {
    const { owner, project, ws } = await team();
    const draft = (await prepare(owner, ws, project.id)).json().draft as Draft;
    await request(`${ws}/projects/${project.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { archived: true },
    });
    const approved = await request(`${ws}/update-drafts/${draft.id}/approve`, {
      method: 'POST',
      actor: owner,
      payload: { health: 'on_track', body: 'Posted after all?' },
    });
    expect(approved.statusCode).toBe(409);
  });

  test('discarded without posting', async () => {
    const { owner, member, project, ws } = await team();
    const draft = (await prepare(owner, ws, project.id)).json().draft as Draft;
    expect(draft.body).toContain('A quiet week');
    const gone = await request(`${ws}/update-drafts/${draft.id}`, {
      method: 'DELETE',
      actor: member,
    });
    expect(gone.statusCode).toBe(204);
    expect(await current(member, ws, project.id)).toBeNull();
    const listed = (
      await request(`${ws}/projects/${project.id}/updates`, { actor: member })
    ).json();
    expect(listed.updates).toEqual([]);
    const again = await request(`${ws}/update-drafts/${draft.id}`, {
      method: 'DELETE',
      actor: member,
    });
    expect(again.statusCode).toBe(404);
  });
});

describe('what is asked', () => {
  const askFor = (actor: Actor, ws: string, projectId: string, today: unknown) =>
    request(`${ws}/projects/${projectId}/update-draft`, {
      method: 'POST',
      actor,
      payload: { today },
    });

  test('a today more than a day from the server is refused, as is one that is no day', async () => {
    const { member, project, ws } = await team();
    for (const today of [day(-10), day(9), day(-2), '2026-13-40', 'tomorrow']) {
      expect((await askFor(member, ws, project.id, today)).statusCode).toBe(400);
    }
    expect(await current(member, ws, project.id)).toBeNull();
    // A zone a day either side of the server's is anyone's today.
    for (const today of [day(-1), day(1)]) {
      expect((await askFor(member, ws, project.id, today)).statusCode).toBe(201);
    }
  });

  test('reading the waiting draft is limited to 120 a minute', async () => {
    const { member, project, ws } = await team();
    const statuses: number[] = [];
    for (let n = 0; n < 121; n++) {
      statuses.push(
        (await request(`${ws}/projects/${project.id}/update-draft`, { actor: member })).statusCode,
      );
    }
    expect(statuses.slice(0, 120).every((status) => status === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe('who may', () => {
  test('a guest reads updates but may not see, ask for, approve or discard a draft', async () => {
    const { member, guest, project, ws } = await team();
    const draft = (await prepare(member, ws, project.id)).json().draft as Draft;
    expect(
      (await request(`${ws}/projects/${project.id}/update-draft`, { actor: guest })).statusCode,
    ).toBe(403);
    expect((await prepare(guest, ws, project.id)).statusCode).toBe(403);
    const approve = await request(`${ws}/update-drafts/${draft.id}/approve`, {
      method: 'POST',
      actor: guest,
      payload: { health: 'on_track', body: 'Mine now' },
    });
    expect(approve.statusCode).toBe(403);
    const discard = await request(`${ws}/update-drafts/${draft.id}`, {
      method: 'DELETE',
      actor: guest,
    });
    expect(discard.statusCode).toBe(403);
    expect((await current(member, ws, project.id))?.id).toBe(draft.id);
  });

  test('outside the workspace, nothing is found', async () => {
    const { member, project, ws } = await team();
    const draft = (await prepare(member, ws, project.id)).json().draft as Draft;
    const stranger = await createActor('Stranger');
    expect(
      (await request(`${ws}/projects/${project.id}/update-draft`, { actor: stranger })).statusCode,
    ).toBe(404);
    expect((await prepare(stranger, ws, project.id)).statusCode).toBe(404);
    const approve = await request(`${ws}/update-drafts/${draft.id}/approve`, {
      method: 'POST',
      actor: stranger,
      payload: { health: 'on_track', body: 'Not mine' },
    });
    expect(approve.statusCode).toBe(404);

    // Their own workspace does not reach ours either.
    const theirs = await createWorkspace(stranger, 'Theirs');
    const from = `/workspaces/${theirs.id}`;
    expect((await prepare(stranger, from, project.id)).statusCode).toBe(404);
    const across = await request(`${from}/update-drafts/${draft.id}/approve`, {
      method: 'POST',
      actor: stranger,
      payload: { health: 'on_track', body: 'Not mine' },
    });
    expect(across.statusCode).toBe(404);
    const discard = await request(`${from}/update-drafts/${draft.id}`, {
      method: 'DELETE',
      actor: stranger,
    });
    expect(discard.statusCode).toBe(404);
  });
});

describe('the weekly look', () => {
  test('drafts busy boards only, by no one, once a week, keeping what waits', async () => {
    const { owner, member, workspace, project, ws, file, move } = await team();
    const quiet = await createProject(owner, workspace.id, 'Quiet');
    const shipped = await file('Fix login');
    await move(shipped.id, 'DONE');
    const { db } = await getHarness();

    expect(await prepareWeeklyDrafts(db)).toBe(1);
    const draft = await current(member, ws, project.id);
    expect(draft).toMatchObject({ health: 'on_track', preparedByName: null });
    expect(draft?.body).toContain(shipped.key);
    expect(await current(member, ws, quiet.id)).toBeNull();

    // Already written this week: a second look writes nothing.
    expect(await prepareWeeklyDrafts(db)).toBe(0);

    // Discarded, it is not written again the same week...
    await request(`${ws}/update-drafts/${draft!.id}`, { method: 'DELETE', actor: member });
    expect(await prepareWeeklyDrafts(db)).toBe(0);
    expect(await current(member, ws, project.id)).toBeNull();

    // ...but the next week it is.
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(projectUpdateDrafts)
      .set({ preparedAt: new Date(Date.now() - 7 * DAY_MS) })
      .where(eq(projectUpdateDrafts.id, draft!.id));
    expect(await prepareWeeklyDrafts(db)).toBe(1);
  });

  test('a visitor’s sandbox is not drafted for', async () => {
    const { owner, project, ws, member, file, move } = await team();
    const shipped = await file('Fix login');
    await move(shipped.id, 'DONE');
    const { db, ownerDb } = await getHarness();
    await ownerDb
      .update(users)
      .set({ sandboxUntil: new Date(Date.now() + DAY_MS) })
      .where(eq(users.id, owner.id));
    expect(await prepareWeeklyDrafts(db)).toBe(0);
    expect(await current(member, ws, project.id)).toBeNull();
  });

  test('a draft someone asked for is not written over', async () => {
    const { member, project, ws, file, move } = await team();
    const asked = (await prepare(member, ws, project.id)).json().draft as Draft;
    const shipped = await file('Fix login');
    await move(shipped.id, 'DONE');
    const { db, ownerDb } = await getHarness();
    // Even when it was asked for a week ago and still waits.
    await ownerDb
      .update(projectUpdateDrafts)
      .set({ preparedAt: new Date(Date.now() - 8 * DAY_MS) })
      .where(eq(projectUpdateDrafts.id, asked.id));
    expect(await prepareWeeklyDrafts(db)).toBe(0);
    const still = await current(member, ws, project.id);
    expect(still?.id).toBe(asked.id);
    expect(still?.body).toContain('A quiet week');
  });
});
