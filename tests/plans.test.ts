import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import type { PlanDraft } from '@robis/shared';
import {
  ACTOR_PASSWORD,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  planCalls,
  request,
  resetDatabase,
  setPlan,
} from './harness.ts';

/**
 * Project plans: a draft from the planner, asked only for members, and an
 * edited draft filed on a board in one go as an issue, its tasks as
 * sub-issues, and blocked-by links between them.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DRAFT: PlanDraft = {
  app: 'calculator',
  platform: 'web',
  platformLabel: 'Web app',
  features: [],
  questions: [],
  tasks: [],
  criticalPath: [],
  finishDay: 0,
};

async function team() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const ben = await createActor('Ben');
  await addMember(owner, workspace.id, ben, 'MEMBER');
  const board = await createProject(owner, workspace.id, 'Calculator');
  return { owner, ben, workspace, board, ws: `/workspaces/${workspace.id}` };
}

describe('a draft', () => {
  test('asks the planner with members and their roles, and returns its plan', async () => {
    const { owner, ben, ws } = await team();
    setPlan({ kind: 'plan', plan: DRAFT });
    const response = await request(`${ws}/plans/draft`, {
      method: 'POST',
      actor: owner,
      payload: {
        description: 'A calculator app',
        people: [
          { userId: owner.id, roles: ['frontend'] },
          { userId: ben.id, roles: ['backend'] },
        ],
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().app).toBe('calculator');
    expect(planCalls).toHaveLength(1);
    expect(planCalls[0]?.people).toEqual([
      { id: owner.id, roles: ['frontend'] },
      { id: ben.id, roles: ['backend'] },
    ]);
  });

  test('someone outside the workspace is not planned for, and the planner is not asked', async () => {
    const { owner, ws } = await team();
    const outsider = await createActor('Outsider');
    setPlan({ kind: 'plan', plan: DRAFT });
    const response = await request(`${ws}/plans/draft`, {
      method: 'POST',
      actor: owner,
      payload: { description: 'A shop', people: [{ userId: outsider.id, roles: ['backend'] }] },
    });
    expect(response.statusCode).toBe(400);
    expect(planCalls).toHaveLength(0);
  });

  test('a planner that is down says so, and one that refuses says that', async () => {
    const { owner, ws } = await team();
    setPlan({ kind: 'unavailable' });
    const down = await request(`${ws}/plans/draft`, {
      method: 'POST',
      actor: owner,
      payload: { description: 'A shop' },
    });
    expect(down.statusCode).toBe(503);
    setPlan({ kind: 'refused' });
    const refused = await request(`${ws}/plans/draft`, {
      method: 'POST',
      actor: owner,
      payload: { description: 'A shop' },
    });
    expect(refused.statusCode).toBe(400);
  });

  test('a stranger gets nothing and a guest may not plan', async () => {
    const { owner, workspace, ws } = await team();
    setPlan({ kind: 'plan', plan: DRAFT });
    const stranger = await createActor('Stranger');
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    for (const [actor, status] of [
      [stranger, 404],
      [guest, 403],
    ] as const) {
      const response = await request(`${ws}/plans/draft`, {
        method: 'POST',
        actor,
        payload: { description: 'A shop' },
      });
      expect(response.statusCode).toBe(status);
    }
    expect(planCalls).toHaveLength(0);
  });
});

describe('filing a plan', () => {
  test('an issue, its tasks as sub-issues in order, with assignees, estimates and links', async () => {
    const { owner, ben, ws, board } = await team();
    await request(`${ws}/projects/${board.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Already here' },
    });
    const response = await request(`${ws}/projects/${board.id}/plans`, {
      method: 'POST',
      actor: owner,
      payload: {
        title: 'Plan: calculator',
        description: 'Finishes in about 6 working days.',
        dueOn: '2027-01-12',
        tasks: [
          { key: 'contract', title: 'Agree the API contract', assigneeId: ben.id, days: 0.5 },
          {
            key: 'core-api',
            title: 'Build the core endpoints',
            assigneeId: ben.id,
            days: 3,
            waitsFor: ['contract'],
          },
          {
            key: 'core-ui',
            title: 'Build the main screen',
            assigneeId: owner.id,
            days: 3,
            waitsFor: ['contract'],
            note: 'Waits for the contract: needs the agreed API contract.',
            dueOn: '2027-01-07',
          },
          { key: 'connect', title: 'Connect them', waitsFor: ['core-api', 'core-ui'] },
        ],
      },
    });
    expect(response.statusCode).toBe(201);
    const body = response.json();
    expect(body.issues.map((i: { planKey: string }) => i.planKey)).toEqual([
      'contract',
      'core-api',
      'core-ui',
      'connect',
    ]);
    expect(body.links).toBe(4);

    // Keys follow the plan, and the board reads it top down above what was there.
    const numbers = [body.parent, ...body.issues].map((i: { key: string }) =>
      Number(i.key.split('-')[1]),
    );
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
    const listed = (await request(`${ws}/projects/${board.id}/issues`, { actor: owner })).json()
      .issues as { title: string; position: string }[];
    const onBoard = [...listed]
      .sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0))
      .map((i) => i.title);
    expect(onBoard).toEqual([
      'Plan: calculator',
      'Agree the API contract',
      'Build the core endpoints',
      'Build the main screen',
      'Connect them',
      'Already here',
    ]);

    const byPlan = Object.fromEntries(
      body.issues.map((i: { planKey: string; id: string }) => [i.planKey, i.id]),
    );
    const coreUi = (await request(`${ws}/issues/${byPlan['core-ui']}`, { actor: owner })).json()
      .issue;
    expect(coreUi.parent.id).toBe(body.parent.id);
    expect(coreUi.assigneeId).toBe(owner.id);
    expect(coreUi.estimateMinutes).toBe(3 * 8 * 60);
    expect(coreUi.description).toContain('needs the agreed API contract');
    expect(coreUi.dueOn).toBe('2027-01-07');
    const parent = (await request(`${ws}/issues/${body.parent.id}`, { actor: owner })).json().issue;
    expect(parent.dueOn).toBe('2027-01-12');
    const connect = (await request(`${ws}/issues/${byPlan.connect}`, { actor: owner })).json()
      .issue;
    expect(connect.dueOn).toBeNull();

    const blocks = (
      await request(`${ws}/issues/${byPlan.connect}/blocks`, { actor: owner })
    ).json();
    expect(blocks.blockedBy.map((b: { id: string }) => b.id).sort()).toEqual(
      [byPlan['core-api'], byPlan['core-ui']].sort(),
    );
  });

  test('a loop, a wait for a task not in the plan, or an outsider assigned files nothing', async () => {
    const { owner, ws, board } = await team();
    const outsider = await createActor('Outsider');
    for (const [tasks, code] of [
      [
        [
          { key: 'a', title: 'A', waitsFor: ['b'] },
          { key: 'b', title: 'B', waitsFor: ['a'] },
        ],
        'plan_loop',
      ],
      [[{ key: 'a', title: 'A', waitsFor: ['z'] }], 'plan_unknown'],
      [[{ key: 'a', title: 'A', assigneeId: outsider.id }], 'bad_assignee'],
    ] as const) {
      const response = await request(`${ws}/projects/${board.id}/plans`, {
        method: 'POST',
        actor: owner,
        payload: { title: 'Plan', tasks },
      });
      expect(response.statusCode).toBe(400);
      expect(response.json().error).toBe(code);
    }
    const listed = await request(`${ws}/projects/${board.id}/issues`, { actor: owner });
    expect(listed.json().issues).toHaveLength(0);
  });

  test('the same plan sent twice is filed once', async () => {
    const { owner, ws, board } = await team();
    const payload = {
      planId: crypto.randomUUID(),
      title: 'Plan',
      tasks: [
        { key: 'a', title: 'A' },
        { key: 'b', title: 'B', waitsFor: ['a'] },
      ],
    };
    const send = () =>
      request(`${ws}/projects/${board.id}/plans`, { method: 'POST', actor: owner, payload });
    const first = await send();
    expect(first.statusCode).toBe(201);
    expect(first.json().parent.id).toBe(payload.planId);
    const again = await send();
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('plan_filed');
    const listed = await request(`${ws}/projects/${board.id}/issues`, { actor: owner });
    expect(listed.json().issues).toHaveLength(3);
  });

  test('a task that joins many lanes may wait for more than one issue takes by hand', async () => {
    const { owner, ws, board } = await team();
    const lanes = Array.from({ length: 25 }, (_, n) => ({ key: `lane-${n}`, title: `Lane ${n}` }));
    const response = await request(`${ws}/projects/${board.id}/plans`, {
      method: 'POST',
      actor: owner,
      payload: {
        title: 'Plan',
        tasks: [...lanes, { key: 'connect', title: 'Connect', waitsFor: lanes.map((l) => l.key) }],
      },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().links).toBe(25);
  });

  test('only a person in the app files a plan, on a board in this workspace', async () => {
    const { owner, ws, board } = await team();
    const made = await request('/me/tokens', {
      method: 'POST',
      actor: owner,
      payload: { name: 'script', write: true, password: ACTOR_PASSWORD, lifetimeDays: 30 },
    });
    const payload = { title: 'Plan', tasks: [{ key: 'a', title: 'A' }] };
    const viaToken = await request(`${ws}/projects/${board.id}/plans`, {
      method: 'POST',
      headers: { authorization: `Bearer ${made.json().secret}` },
      payload,
    });
    expect(viaToken.statusCode).toBe(403);
    const elsewhere = await request(`${ws}/projects/00000000-0000-4000-8000-000000000000/plans`, {
      method: 'POST',
      actor: owner,
      payload,
    });
    expect(elsewhere.statusCode).toBe(404);
  });
});
