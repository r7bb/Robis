import { afterAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { runAutomationJobs } from '@robis/api/automation-runner';
import { automationRuns, comments } from '@robis/database';
import { eq } from 'drizzle-orm';
import { type Actor, closeHarness, getHarness, request, resetDatabase } from './harness.ts';
import {
  expectNothingOf,
  privateBoardWorld,
  SECRET_TITLE,
  type World,
} from './private-board-fixture.ts';

/**
 * Private boards and what runs for someone: an automation rule acts for
 * the admin who wrote it, so it never sees, comments on or moves an issue
 * on a private board they are not on, and a webhook naming a hidden key is
 * answered as one naming no issue at all. The observer reads no decision
 * kept on a private board, and a private board is never kept as a board
 * template for the whole workspace.
 */

setDefaultTimeout(60_000);
beforeEach(resetDatabase);
afterAll(closeHarness);

const quiet = { error() {} };
const ws = (world: World) => `/workspaces/${world.workspace.id}`;

/** Run automation jobs until none are left, as the API's runner would. */
async function drain() {
  const { db } = await getHarness();
  for (let pass = 0; pass < 20; pass++) {
    if ((await runAutomationJobs(db, 'test-runner', quiet)) === 0) return;
  }
  throw new Error('automation jobs never ran out');
}

async function makeRule(world: World, actor: Actor, body: Record<string, unknown>) {
  const made = await request(`${ws(world)}/automations`, {
    method: 'POST',
    actor,
    payload: { name: 'A rule', conditions: [], ...body },
  });
  expect(made.statusCode).toBe(201);
  return made.json() as { rule: { id: string }; webhookToken: string | null };
}

async function fileOn(world: World, projectId: string, title: string) {
  const filed = await request(`${ws(world)}/projects/${projectId}/issues`, {
    method: 'POST',
    actor: world.owner,
    payload: { title },
  });
  expect(filed.statusCode).toBe(201);
  return filed.json().issue.id as string;
}

async function commentsOn(issueId: string) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({ body: comments.body })
    .from(comments)
    .where(eq(comments.issueId, issueId));
}

describe('a rule written by an admin not on a private board', () => {
  test('does not act on that board’s issues; the maker’s own rule does', async () => {
    const world = await privateBoardWorld();
    await makeRule(world, world.outsiders.admin, {
      trigger: 'issue.created',
      action: { kind: 'comment', body: 'An outsider rule saw this' },
    });
    const hidden = await fileOn(world, world.board.id, `${SECRET_TITLE} again`);
    const open = await fileOn(world, world.open.id, 'Public plover');
    await drain();
    expect((await commentsOn(hidden)).map((c) => c.body).join(' ')).not.toContain('outsider rule');
    expect((await commentsOn(open)).map((c) => c.body).join(' ')).toContain('outsider rule');

    await makeRule(world, world.owner, {
      trigger: 'issue.created',
      action: { kind: 'comment', body: 'The maker’s rule saw this' },
    });
    const later = await fileOn(world, world.board.id, `${SECRET_TITLE} once more`);
    await drain();
    expect((await commentsOn(later)).map((c) => c.body).join(' ')).toContain('maker’s rule');
  });

  test('stops moving what matches on a board made private after it was written', async () => {
    const world = await privateBoardWorld();
    const { owner } = world;
    const later = await request(`${ws(world)}/projects`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Later Board', key: 'LATE' },
    });
    expect(later.statusCode).toBe(201);
    const laterId = later.json().project.id as string;
    const waiting = await fileOn(world, laterId, 'Quiet pelican');
    // Written while the board was public, so the rule was allowed then.
    const made = await makeRule(world, world.outsiders.admin, {
      trigger: 'issue.created',
      action: {
        kind: 'move_matching',
        projectId: laterId,
        conditions: [{ field: 'title', op: 'contains', value: 'pelican' }],
        status: 'DONE',
      },
    });
    const hidden = await request(`${ws(world)}/projects/${laterId}/privacy`, {
      method: 'PUT',
      actor: owner,
      payload: { private: true, keep: [] },
    });
    expect(hidden.statusCode).toBe(200);
    await fileOn(world, world.open.id, 'A trigger');
    await drain();

    const { ownerDb } = await getHarness();
    const runs = await ownerDb
      .select({ outcome: automationRuns.outcome, note: automationRuns.note })
      .from(automationRuns)
      .where(eq(automationRuns.ruleId, made.rule.id));
    expect(runs.map((run) => run.outcome)).toEqual(['failed']);
    expect(runs[0]!.note).toContain('gone or archived');
    const issue = await request(`${ws(world)}/issues/${waiting}`, { actor: owner });
    expect(issue.json().issue.status).not.toBe('DONE');
  });
});

describe('an incoming webhook naming a key', () => {
  test('answers a hidden issue’s key as it answers a key no issue has', async () => {
    const world = await privateBoardWorld();
    const made = await makeRule(world, world.outsiders.admin, {
      trigger: 'webhook.received',
      action: { kind: 'comment_by_key', keyPath: 'key', body: 'Seen by a hook' },
    });
    const send = (key: string) =>
      request(`/hooks/automations/${made.rule.id}/${made.webhookToken}`, {
        method: 'POST',
        payload: { key },
      });
    const hidden = await send(`${world.board.key}-${world.issue.number}`);
    const missing = await send(`${world.board.key}-9999`);
    expect(hidden.statusCode).toBe(missing.statusCode);
    expect(hidden.json()).toEqual(missing.json());
    expect((await commentsOn(world.issue.id)).map((c) => c.body).join(' ')).not.toContain(
      'Seen by a hook',
    );

    const { ownerDb } = await getHarness();
    const notes = await ownerDb
      .select({ note: automationRuns.note })
      .from(automationRuns)
      .where(eq(automationRuns.ruleId, made.rule.id));
    expect(notes).toHaveLength(2);
    expect(notes[0]!.note).toBe(notes[1]!.note);
  });
});

describe('the observer', () => {
  test('reads no decision kept on a private board it is not on', async () => {
    const world = await privateBoardWorld();
    const { owner } = world;
    const decide = (title: string, projectId: string) =>
      request(`${ws(world)}/decisions`, {
        method: 'POST',
        actor: owner,
        payload: { title, statement: 'We keep it', projectId },
      });
    expect((await decide(`${SECRET_TITLE} decision`, world.board.id)).statusCode).toBe(201);
    expect((await decide('Open decision', world.open.id)).statusCode).toBe(201);
    const on = await request(`${ws(world)}/course`, {
      method: 'PUT',
      actor: owner,
      payload: { on: true, timeZone: 'Europe/London' },
    });
    expect(on.statusCode).toBe(200);
    const observe = (userId: string) =>
      request(`${ws(world)}/course/observers/${userId}`, {
        method: 'PUT',
        actor: owner,
        payload: { observer: true },
      });
    expect((await observe(world.outsiders.guest.id)).statusCode).toBe(200);
    const outside = await request(`${ws(world)}/observer/decisions`, {
      actor: world.outsiders.guest,
    });
    expect(outside.statusCode).toBe(200);
    expect(outside.body).toContain('Open decision');
    expectNothingOf(world, outside.body, 'outside observer decisions');

    // One observer at a time: now the guest who is on the board.
    expect((await observe(world.insiders.insideGuest.id)).statusCode).toBe(200);
    const inside = await request(`${ws(world)}/observer/decisions`, {
      actor: world.insiders.insideGuest,
    });
    expect(inside.statusCode).toBe(200);
    expect(inside.body).toContain(SECRET_TITLE);
  });
});

describe('a board template', () => {
  test('is never saved from a private board', async () => {
    const world = await privateBoardWorld();
    const save = (projectId: string, name: string) =>
      request(`${ws(world)}/projects/${projectId}/board-template`, {
        method: 'POST',
        actor: world.owner,
        payload: { name },
      });
    const refused = await save(world.board.id, 'Quiet board');
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('private_board');
    expect((await save(world.open.id, 'Open board')).statusCode).toBeLessThan(300);
  });
});
