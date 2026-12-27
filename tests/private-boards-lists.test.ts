import { afterAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { closeHarness, request, resetDatabase } from './harness.ts';
import {
  expectNothingOf,
  insiderCallers,
  outsiderCallers,
  privateBoardWorld,
  SECRET_BOARD,
  SECRET_TITLE,
  type World,
} from './private-board-fixture.ts';

/**
 * Private boards in the workspace's own lists and the pages beside an
 * issue: stars and watching, labels, customers, the Trash, time blocks,
 * documents and decisions on the board, saved views and favourites, and
 * handing work to an agent. Someone off the board finds nothing of it, as
 * if it were not there; the board's own people work as before.
 */

setDefaultTimeout(60_000);
beforeEach(resetDatabase);
afterAll(closeHarness);

/** Not found, or (for a guest or an agent a route is not for) forbidden: never the thing. */
const HIDDEN = [403, 404];

const ws = (world: World) => `/workspaces/${world.workspace.id}`;

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Asks as every outsider and expects nothing of the board back. */
async function outsidersFindNothing(
  world: World,
  path: string,
  method: Method = 'GET',
  payload?: object,
) {
  for (const caller of outsiderCallers(world)) {
    const response = await request(`${ws(world)}${path}`, {
      ...caller.options,
      method,
      ...(payload ? { payload } : {}),
    });
    if (method !== 'GET') {
      const hidden = HIDDEN.includes(response.statusCode) ? 'hidden' : response.statusCode;
      expect([caller.label, path, hidden]).toEqual([caller.label, path, 'hidden']);
    }
    expectNothingOf(world, response.body, `${caller.label} ${method} ${path}`);
  }
}

describe('a private board’s issue beside it', () => {
  test('cannot be starred, watched, labelled or planned by an outsider', async () => {
    const world = await privateBoardWorld();
    const id = world.issue.id;
    await outsidersFindNothing(world, `/issues/${id}/star`, 'PUT');
    await outsidersFindNothing(world, `/issues/${id}/watch`, 'PUT');
    await outsidersFindNothing(world, `/issues/${id}/labels`, 'PUT', { labelIds: [] });
    await outsidersFindNothing(world, `/issues/${id}/customer-requests`, 'POST', {
      name: 'Acme',
    });
    await outsidersFindNothing(world, '/time-blocks', 'POST', {
      issueId: id,
      startsAt: '2027-01-04T09:00:00.000Z',
      endsAt: '2027-01-04T10:00:00.000Z',
    });
    for (const caller of insiderCallers(world).slice(0, 2)) {
      const starred = await request(`${ws(world)}/issues/${id}/star`, {
        ...caller.options,
        method: 'PUT',
      });
      expect([caller.label, starred.statusCode < 300]).toEqual([caller.label, true]);
      const stars = await request(`${ws(world)}/stars`, caller.options);
      expect(stars.body).toContain(SECRET_TITLE);
    }
  });

  test('is not counted on a label or a customer an outsider can see', async () => {
    const world = await privateBoardWorld();
    const { owner } = world;
    const made = await request(`${ws(world)}/labels`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Urgent', colour: 'rose' },
    });
    expect(made.statusCode).toBe(201);
    const labelId = made.json().label.id as string;
    const labelled = await request(`${ws(world)}/issues/${world.issue.id}/labels`, {
      method: 'PUT',
      actor: owner,
      payload: { labelIds: [labelId] },
    });
    expect(labelled.statusCode).toBe(200);
    const asked = await request(`${ws(world)}/issues/${world.issue.id}/customer-requests`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Acme' },
    });
    expect(asked.statusCode).toBe(201);

    for (const actor of [world.outsiders.admin, world.outsiders.member]) {
      const labels = await request(`${ws(world)}/labels`, { actor });
      const urgent = labels.json().labels.find((l: { id: string }) => l.id === labelId);
      expect(urgent.issues).toBe(0);
      const onLabel = await request(`${ws(world)}/labels/${labelId}/issues`, { actor });
      expect(onLabel.json().total).toBe(0);
      expectNothingOf(world, onLabel.body, 'label issues');
      const customers = await request(`${ws(world)}/customers`, { actor });
      expectNothingOf(world, customers.body, 'customers');
      const acme = customers.json().customers.find((c: { name: string }) => c.name === 'Acme');
      const customerId = acme.id as string;
      const requests = await request(`${ws(world)}/customers/${customerId}/requests`, { actor });
      expectNothingOf(world, requests.body, 'customer requests');
    }

    const insiderLabels = await request(`${ws(world)}/labels/${labelId}/issues`, {
      actor: world.insiders.insider,
    });
    expect(insiderLabels.json().total).toBe(1);
    expect(insiderLabels.body).toContain(SECRET_TITLE);
  });
});

describe('the Trash', () => {
  test('keeps a private board’s deleted issue from an outsider, an admin included', async () => {
    const world = await privateBoardWorld();
    const deleted = await request(`${ws(world)}/issues/${world.issue.id}`, {
      method: 'DELETE',
      actor: world.owner,
    });
    expect(deleted.statusCode).toBeLessThan(300);
    await outsidersFindNothing(world, '/trash');
    await outsidersFindNothing(world, `/trash/${world.issue.id}/restore`, 'POST');
    await outsidersFindNothing(world, `/trash/${world.issue.id}`, 'DELETE');
    const insider = await request(`${ws(world)}/trash`, { actor: world.insiders.insider });
    expect(insider.body).toContain(SECRET_TITLE);
    const restored = await request(`${ws(world)}/trash/${world.issue.id}/restore`, {
      method: 'POST',
      actor: world.owner,
    });
    expect(restored.statusCode).toBeLessThan(300);
  });
});

describe('documents and decisions on a private board', () => {
  test('are found by the board’s people only', async () => {
    const world = await privateBoardWorld();
    const { owner, board } = world;
    const doc = await request(`${ws(world)}/documents`, {
      method: 'POST',
      actor: owner,
      payload: { title: `${SECRET_TITLE} notes`, projectId: board.id },
    });
    expect(doc.statusCode).toBe(201);
    const documentId = doc.json().document.id as string;
    const decided = await request(`${ws(world)}/decisions`, {
      method: 'POST',
      actor: owner,
      payload: {
        title: `${SECRET_TITLE} decision`,
        statement: 'We keep it quiet',
        projectId: board.id,
        sources: [{ kind: 'issue', refId: world.issue.id }],
      },
    });
    expect(decided.statusCode).toBe(201);
    const decisionId = decided.json().decision.id as string;

    for (const path of [
      '/documents',
      `/documents/${documentId}`,
      '/decisions',
      `/decisions/${decisionId}`,
      `/decisions-linked?kind=issue&refId=${world.issue.id}`,
    ]) {
      await outsidersFindNothing(world, path);
    }
    for (const caller of outsiderCallers(world)) {
      for (const path of [`/documents/${documentId}`, `/decisions/${decisionId}`]) {
        const read = await request(`${ws(world)}${path}`, caller.options);
        expect([caller.label, path, HIDDEN.includes(read.statusCode)]).toEqual([
          caller.label,
          path,
          true,
        ]);
      }
    }
    // Nor may an outsider start a document on the board.
    const sneaked = await request(`${ws(world)}/documents`, {
      method: 'POST',
      actor: world.outsiders.member,
      payload: { title: 'Sneaking in', projectId: board.id },
    });
    expect(HIDDEN.includes(sneaked.statusCode) || sneaked.statusCode === 400).toBe(true);

    const insider = world.insiders.insider;
    const docs = await request(`${ws(world)}/documents`, { actor: insider });
    expect(docs.body).toContain(SECRET_TITLE);
    const decision = await request(`${ws(world)}/decisions/${decisionId}`, { actor: insider });
    expect(decision.statusCode).toBe(200);
  });
});

describe('saved views and favourites', () => {
  test('a private board’s view and the board itself cannot be kept or changed by an outsider', async () => {
    const world = await privateBoardWorld();
    const made = await request(`${ws(world)}/projects/${world.board.id}/views`, {
      method: 'POST',
      actor: world.owner,
      payload: { name: 'Done work', filter: { status: 'DONE' } },
    });
    expect(made.statusCode).toBe(201);
    const viewId = made.json().view.id as string;
    await outsidersFindNothing(world, `/views/${viewId}`, 'PATCH', { name: 'Mine now' });
    await outsidersFindNothing(world, `/views/${viewId}`, 'DELETE');
    await outsidersFindNothing(world, `/favourites/view/${viewId}`, 'PUT');
    await outsidersFindNothing(world, `/favourites/project/${world.board.id}`, 'PUT');
    const kept = await request(`${ws(world)}/favourites/project/${world.board.id}`, {
      method: 'PUT',
      actor: world.insiders.insider,
    });
    expect(kept.statusCode).toBeLessThan(300);
  });
});

describe('handing work to an agent', () => {
  test('is refused for an agent not on the private board', async () => {
    const world = await privateBoardWorld();
    const path = `${ws(world)}/issues/${world.issue.id}/handoffs`;
    const refused = await request(path, {
      method: 'POST',
      actor: world.owner,
      payload: { agentId: world.agent.id },
    });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('agent_not_on_board');
    const handed = await request(path, {
      method: 'POST',
      actor: world.owner,
      payload: { agentId: world.insideAgent.id },
    });
    expect(handed.statusCode).toBe(201);
  });
});

describe('a private board in the admin’s rule and workflow pages', () => {
  const tryAs = (world: World, actor: World['owner'], payload: object) =>
    request(`${ws(world)}/automations/preview`, { method: 'POST', actor, payload });

  test('trying a rule shows an outsider admin nothing of it', async () => {
    const world = await privateBoardWorld();
    const { admin } = world.outsiders;
    const lately = { trigger: 'issue.created', conditions: [] };
    const seen = await tryAs(world, admin, lately);
    expect(seen.statusCode).toBe(200);
    expectNothingOf(world, seen.body, 'admin preview of recent issues');
    expect((await tryAs(world, world.owner, lately)).body).toContain(SECRET_TITLE);

    const moving = await tryAs(world, admin, {
      trigger: 'schedule',
      schedule: { every: 'weekday', time: '08:30', timeZone: 'UTC' },
      action: {
        kind: 'move_matching',
        projectId: world.board.id,
        conditions: [{ field: 'title', op: 'contains', value: 'plover' }],
        status: 'DONE',
      },
    });
    expect(moving.statusCode).toBe(200);
    expect(moving.json().steps[0]).toMatchObject({ ok: false, issues: [] });
    expectNothingOf(world, moving.body, 'admin preview of a move');

    const byKey = await tryAs(world, admin, {
      trigger: 'webhook.received',
      action: { kind: 'comment_by_key', keyPath: 'key', body: 'Seen' },
      sample: JSON.stringify({ key: `${world.board.key}-${world.issue.number}` }),
    });
    expect(byKey.statusCode).toBe(200);
    expect(byKey.json().steps[0]).toMatchObject({ ok: false, issues: [] });
    expect(JSON.stringify(byKey.json().steps[0].issues)).not.toContain(SECRET_TITLE);
  });

  test('an outsider admin cannot aim a rule at it', async () => {
    const world = await privateBoardWorld();
    const made = await request(`${ws(world)}/automations`, {
      method: 'POST',
      actor: world.outsiders.admin,
      payload: {
        name: 'Into the dark',
        trigger: 'schedule',
        schedule: { every: 'day', time: '09:00', timeZone: 'UTC' },
        action: { kind: 'file_issue', projectId: world.board.id, title: 'Peek' },
      },
    });
    expect(made.statusCode).toBe(400);
    expect(made.json().error).toBe('not_a_board');
  });

  test('the workflow approvers list and setter keep it from an outsider admin', async () => {
    const world = await privateBoardWorld();
    const { admin } = world.outsiders;
    const listed = await request(`${ws(world)}/workflows/approvers`, { actor: admin });
    expect(listed.statusCode).toBe(200);
    expectNothingOf(world, listed.body, 'admin approvers list');
    expect(listed.body).toContain('Open Board');
    const mine = await request(`${ws(world)}/workflows/approvers`, { actor: world.owner });
    expect(mine.body).toContain(SECRET_BOARD);

    const set = await request(`${ws(world)}/workflows/approvers/${world.board.id}`, {
      method: 'PUT',
      actor: admin,
      payload: { userId: admin.id },
    });
    expect(set.statusCode).toBe(404);
    expectNothingOf(world, set.body, 'admin naming an approver');

    // The maker may not name someone who cannot read the board.
    const off = await request(`${ws(world)}/workflows/approvers/${world.board.id}`, {
      method: 'PUT',
      actor: world.owner,
      payload: { userId: world.outsiders.member.id },
    });
    expect(off.statusCode).toBe(400);
    expect(off.json().error).toBe('bad_approver');
  });
});
