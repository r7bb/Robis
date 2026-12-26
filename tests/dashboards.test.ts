import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, dashboards } from '@robis/database';
import { DASHBOARD_WIDGETS_MAX, DASHBOARDS_MAX, DASHBOARDS_PER_PERSON_MAX } from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';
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
 * Dashboards: Insights views pinned in someone's own order. Each person
 * sees their own and the shared ones; a private one is nobody else's to
 * see, an admin's included; only its maker (or an admin, for a shared one)
 * changes or deletes it; boards named in widgets must be the workspace's;
 * the caps hold; another workspace neither sees nor touches them; and the
 * maker's account copy and deletion take them in.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Dashboard = {
  id: string;
  name: string;
  shared: boolean;
  ownerId: string | null;
  ownerName: string | null;
  canChange: boolean;
  widgets: { kind: string; options: Record<string, unknown> }[];
};

const FLOW = { kind: 'flow', options: {} };
const BREAKDOWN = {
  kind: 'breakdown',
  options: { measure: 'open', slice: 'label', period: '4w' },
};

async function setUp() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const make = (actor: Actor, payload: Record<string, unknown>) =>
    request(`${ws}/dashboards`, { method: 'POST', actor, payload });
  const change = (actor: Actor, id: string, payload: Record<string, unknown>) =>
    request(`${ws}/dashboards/${id}`, { method: 'PATCH', actor, payload });
  const remove = (actor: Actor, id: string) =>
    request(`${ws}/dashboards/${id}`, { method: 'DELETE', actor });
  const read = (actor: Actor, id: string) => request(`${ws}/dashboards/${id}`, { actor });
  const list = async (actor: Actor) =>
    (await request(`${ws}/dashboards`, { actor })).json().dashboards as Dashboard[];
  return { owner, member, workspace, ws, make, change, remove, read, list };
}

async function made(answer: { statusCode: number; json: () => { dashboard: Dashboard } }) {
  expect(answer.statusCode).toBe(201);
  return answer.json().dashboard;
}

describe('dashboards', () => {
  test('made, listed (mine and shared), read, changed and deleted', async () => {
    const { owner, member, make, change, remove, read, list } = await setUp();
    const mine = await made(await make(member, { name: '  Mornings ', widgets: [FLOW] }));
    expect(mine).toMatchObject({
      name: 'Mornings',
      shared: false,
      ownerId: member.id,
      ownerName: 'Member',
      canChange: true,
      widgets: [FLOW],
    });
    const team = await made(
      await make(owner, { name: 'Team', shared: true, widgets: [BREAKDOWN, FLOW] }),
    );
    // Options left out come back as none; the order is kept.
    expect(team.widgets).toEqual([BREAKDOWN, FLOW]);

    expect((await list(member)).map((d) => [d.name, d.canChange])).toEqual([
      ['Mornings', true],
      ['Team', false],
    ]);
    expect((await read(member, team.id)).json().dashboard.name).toBe('Team');

    const renamed = await change(member, mine.id, {
      name: 'Every morning',
      widgets: [BREAKDOWN, FLOW],
      shared: true,
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json().dashboard).toMatchObject({
      name: 'Every morning',
      shared: true,
      widgets: [BREAKDOWN, FLOW],
    });

    expect((await remove(member, mine.id)).statusCode).toBe(204);
    expect((await list(member)).map((d) => d.name)).toEqual(['Team']);
    expect((await remove(member, mine.id)).statusCode).toBe(404);
  });

  test('a private dashboard is nobody else’s to see, an admin’s included', async () => {
    const { owner, member, make, change, remove, read, list } = await setUp();
    const mine = await made(await make(member, { name: 'Just me', widgets: [FLOW] }));

    expect(await list(owner)).toEqual([]);
    expect((await read(owner, mine.id)).statusCode).toBe(404);
    expect((await change(owner, mine.id, { name: 'Taken' })).statusCode).toBe(404);
    expect((await remove(owner, mine.id)).statusCode).toBe(404);

    // Shared, it is read by everyone.
    await change(member, mine.id, { shared: true });
    expect((await list(owner)).map((d) => d.name)).toEqual(['Just me']);
  });

  test('only its maker changes one, or an admin a shared one; a guest keeps their own', async () => {
    const { owner, member, workspace, make, change, remove, read } = await setUp();
    const other = await createActor('Other');
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, other, 'MEMBER');
    await addMember(owner, workspace.id, guest, 'GUEST');
    const shared = await made(
      await make(member, { name: 'Shared', shared: true, widgets: [FLOW] }),
    );

    expect((await read(other, shared.id)).json().dashboard.canChange).toBe(false);
    expect((await change(other, shared.id, { name: 'Mine now' })).statusCode).toBe(403);
    expect((await remove(other, shared.id)).statusCode).toBe(403);
    expect((await change(guest, shared.id, { widgets: [] })).statusCode).toBe(403);

    // An admin tidies a shared one.
    expect((await read(owner, shared.id)).json().dashboard.canChange).toBe(true);
    expect((await change(owner, shared.id, { name: 'Tidied' })).statusCode).toBe(200);

    // A guest reads Insights, so keeps dashboards of their own.
    const theirs = await made(await make(guest, { name: 'Guest view', widgets: [FLOW] }));
    expect((await change(guest, theirs.id, { widgets: [BREAKDOWN] })).statusCode).toBe(200);
    expect((await remove(guest, theirs.id)).statusCode).toBe(204);

    expect((await remove(owner, shared.id)).statusCode).toBe(204);
  });

  test('widgets are checked: known views, the right options, this workspace’s boards', async () => {
    const { owner, workspace, make, change } = await setUp();
    const board = await createProject(owner, workspace.id, 'Site');
    const ok = await made(
      await make(owner, {
        name: 'Site',
        widgets: [
          { kind: 'flow', options: { projectId: board.id } },
          { kind: 'breakdown', options: { ...BREAKDOWN.options, projectId: board.id } },
        ],
      }),
    );
    expect(ok.widgets[0]).toEqual({ kind: 'flow', options: { projectId: board.id } });

    expect(
      (await make(owner, { name: 'x', widgets: [{ kind: 'pie', options: {} }] })).statusCode,
    ).toBe(400);
    expect(
      (
        await make(owner, {
          name: 'x',
          widgets: [{ kind: 'breakdown', options: { measure: 'open' } }],
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (await make(owner, { name: 'x', widgets: [{ kind: 'flow', options: { colour: 'red' } }] }))
        .statusCode,
    ).toBe(400);
    expect((await make(owner, { name: '', widgets: [] })).statusCode).toBe(400);
    expect((await make(owner, { name: 'x'.repeat(61) })).statusCode).toBe(400);

    // A board from another workspace is refused, made or changed.
    const stranger = await createActor('Stranger');
    const elsewhere = await createWorkspace(stranger, 'Elsewhere');
    const theirBoard = await createProject(stranger, elsewhere.id, 'Theirs');
    const foreign = { kind: 'triage', options: { projectId: theirBoard.id } };
    const refused = await make(owner, { name: 'x', widgets: [foreign] });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('bad_widget');
    expect((await change(owner, ok.id, { widgets: [foreign] })).statusCode).toBe(400);
  });

  test(`a dashboard holds up to ${DASHBOARD_WIDGETS_MAX} views, a workspace up to ${DASHBOARDS_MAX} dashboards`, async () => {
    const { owner, workspace, make, change } = await setUp();
    const full = Array.from({ length: DASHBOARD_WIDGETS_MAX }, () => FLOW);
    const dashboard = await made(await make(owner, { name: 'Full', widgets: full }));
    expect(dashboard.widgets.length).toBe(DASHBOARD_WIDGETS_MAX);
    expect((await make(owner, { name: 'Over', widgets: [...full, FLOW] })).statusCode).toBe(400);
    expect((await change(owner, dashboard.id, { widgets: [...full, FLOW] })).statusCode).toBe(400);

    const { ownerDb } = await getHarness();
    await ownerDb.insert(dashboards).values(
      Array.from({ length: DASHBOARDS_MAX - 1 }, (_, index) => ({
        workspaceId: workspace.id,
        name: `Dashboard ${index}`,
        ownerId: owner.id,
      })),
    );
    const refused = await make(owner, { name: 'One more' });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('too_many_dashboards');
  });

  test(`one person keeps up to ${DASHBOARDS_PER_PERSON_MAX}; someone else may still make theirs`, async () => {
    const { owner, member, workspace, make } = await setUp();
    const { ownerDb } = await getHarness();
    await ownerDb.insert(dashboards).values(
      Array.from({ length: DASHBOARDS_PER_PERSON_MAX }, (_, index) => ({
        workspaceId: workspace.id,
        name: `Mine ${index}`,
        ownerId: owner.id,
      })),
    );
    const refused = await make(owner, { name: 'One more of mine' });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('too_many_dashboards');
    await made(await make(member, { name: 'Theirs' }));
  });

  test('leaving takes their private dashboards; shared ones stay with no maker', async () => {
    const { owner, member, workspace, ws, make, list } = await setUp();
    const own = await made(await make(member, { name: 'Just mine' }));
    const team = await made(await make(member, { name: 'For the team', shared: true }));
    const removed = await request(`${ws}/members/${member.id}`, { method: 'DELETE', actor: owner });
    expect(removed.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    const left = await ownerDb
      .select({ id: dashboards.id, ownerId: dashboards.ownerId })
      .from(dashboards)
      .where(eq(dashboards.workspaceId, workspace.id));
    expect(left.map((d) => d.id)).not.toContain(own.id);
    expect(left.find((d) => d.id === team.id)?.ownerId).toBeNull();
    expect((await list(owner)).map((d) => d.id)).toContain(team.id);
  });

  test('another workspace’s dashboard is not found, and a made-up id neither', async () => {
    const { owner, make, ws } = await setUp();
    const dashboard = await made(await make(owner, { name: 'Ours', shared: true }));

    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger);
    const there = `/workspaces/${theirs.id}/dashboards/${dashboard.id}`;
    expect((await request(there, { actor: stranger })).statusCode).toBe(404);
    expect(
      (await request(there, { method: 'PATCH', actor: stranger, payload: { name: 'Taken' } }))
        .statusCode,
    ).toBe(404);
    expect((await request(there, { method: 'DELETE', actor: stranger })).statusCode).toBe(404);
    expect(
      (await request(`/workspaces/${theirs.id}/dashboards`, { actor: stranger })).json().dashboards,
    ).toEqual([]);
    // Nor through our workspace's address by someone outside it.
    expect((await request(`${ws}/dashboards`, { actor: stranger })).statusCode).toBe(404);
    expect((await request(`${ws}/dashboards/not-an-id`, { actor: owner })).statusCode).toBe(404);
  });
});

describe('the audit trail', () => {
  test('a shared dashboard is named; a private one is not', async () => {
    const { owner, workspace, make, change, remove } = await setUp();
    const own = await made(await make(owner, { name: 'Secret plans', widgets: [FLOW] }));
    await change(owner, own.id, { name: 'Team', shared: true });
    await change(owner, own.id, { name: 'Team board' });
    await remove(owner, own.id);

    const { ownerDb } = await getHarness();
    const events = await ownerDb
      .select({ type: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.workspaceId, workspace.id), eq(auditEvents.entityType, 'dashboard')),
      )
      .orderBy(asc(auditEvents.seq));
    expect(events.map((event) => [event.type, JSON.parse(String(event.payload))])).toEqual([
      ['dashboard.created', { shared: false, widgets: 1 }],
      ['dashboard.updated', { name: 'Team', shared: true, fields: ['name', 'shared'] }],
      ['dashboard.updated', { name: 'Team board', shared: true, from: 'Team', fields: ['name'] }],
      ['dashboard.deleted', { name: 'Team board', shared: true }],
    ]);
    expect(events.some((event) => String(event.payload).includes('Secret plans'))).toBe(false);
  });
});

describe('the maker’s account', () => {
  test('a copy of the account holds their dashboards', async () => {
    const { member, make } = await setUp();
    await made(await make(member, { name: 'Mornings', widgets: [FLOW] }));
    const copy = await request('/me/export', {
      method: 'POST',
      actor: member,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(copy.statusCode).toBe(200);
    expect(copy.json().dashboards).toEqual([
      expect.objectContaining({
        workspace: 'Engineering',
        name: 'Mornings',
        shared: false,
        widgets: [FLOW],
      }),
    ]);
  });

  test('deleting it takes their own dashboards and leaves shared ones with no maker', async () => {
    const { owner, member, make, change, list } = await setUp();
    const own = await made(await make(member, { name: 'Just me' }));
    const shared = await made(await make(member, { name: 'Team', shared: true }));

    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: member,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);

    const { ownerDb } = await getHarness();
    const left = await ownerDb
      .select({ id: dashboards.id, ownerId: dashboards.ownerId })
      .from(dashboards);
    expect(left).toEqual([{ id: shared.id, ownerId: null }]);
    expect(left.some((row) => row.id === own.id)).toBe(false);

    // Still the workspace's, now an admin's to look after, and kept shared.
    const [kept] = await list(owner);
    expect(kept).toMatchObject({ name: 'Team', ownerId: null, ownerName: null, canChange: true });
    const unshared = await change(owner, shared.id, { shared: false });
    expect(unshared.statusCode).toBe(400);
    expect(unshared.json().error).toBe('dashboard_ownerless');
    expect((await change(owner, shared.id, { name: 'Team, kept' })).statusCode).toBe(200);
  });
});
