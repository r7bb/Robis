import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { issueWatchers, notifications, notify, users } from '@robis/database';
import { handlers } from '@robis/worker/handlers';
import type { AgentStep } from '@robis/worker/sapha-agent';
import { eq, inArray } from 'drizzle-orm';
import {
  type Actor,
  agentCalls,
  closeHarness,
  getHarness,
  request,
  resetDatabase,
  runSapha,
  setAgent,
} from './harness.ts';
import {
  expectNothingOf,
  insiderCallers,
  outsiderCallers,
  privateBoardWorld,
  SECRET_TITLE,
  type World,
} from './private-board-fixture.ts';

/**
 * Private boards in the channels that reach people without them asking for
 * a page: notices (the inbox, and so email and push), search and Sapha.
 * Nothing about the private board reaches anyone not on it.
 */

// The first build of the harness can outlast a hook's usual five seconds.
beforeAll(async () => {
  await getHarness();
}, 60_000);
beforeEach(resetDatabase);
afterAll(closeHarness);

async function usernameOf(actor: Actor) {
  const { db } = await getHarness();
  const [row] = await db
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, actor.id));
  return row!.username;
}

/** The notices made for these people, by person. */
async function noticesFor(ids: readonly string[]) {
  const { db } = await getHarness();
  return db
    .select({ userId: notifications.userId, kind: notifications.kind })
    .from(notifications)
    .where(inArray(notifications.userId, [...ids]));
}

/** Comment on the private board's issue as its maker, and let the worker tell people. */
async function commentOnSecret(world: World, body: string) {
  const said = await request(
    `/workspaces/${world.workspace.id}/issues/${world.issue.id}/comments`,
    {
      method: 'POST',
      actor: world.owner,
      payload: { body },
    },
  );
  expect(said.statusCode).toBe(201);
  const { db } = await getHarness();
  await handlers['notify.mentions']!({ commentId: said.json().comment.id }, { db } as never);
}

describe('notices about a private board', () => {
  test('a mention reaches the people on it, never anyone else', async () => {
    const world = await privateBoardWorld();
    const { admin, member, guest } = world.outsiders;
    const { insider } = world.insiders;
    const names = await Promise.all([admin, member, guest, insider].map(usernameOf));
    await commentOnSecret(world, `Look here ${names.map((n) => `@${n}`).join(' ')}`);

    const made = await noticesFor([admin.id, member.id, guest.id, insider.id]);
    expect(made.filter((n) => n.kind === 'mention').map((n) => n.userId)).toEqual([insider.id]);
  });

  test('a watcher who is not on it hears nothing of its comments', async () => {
    const world = await privateBoardWorld();
    const { member } = world.outsiders;
    const { insider } = world.insiders;
    const { db } = await getHarness();
    // Watching from before the board was private, as it would be.
    await db.insert(issueWatchers).values([
      { userId: member.id, issueId: world.issue.id, workspaceId: world.workspace.id },
      { userId: insider.id, issueId: world.issue.id, workspaceId: world.workspace.id },
    ]);
    await commentOnSecret(world, 'An update for the watchers');
    const made = await noticesFor([member.id, insider.id]);
    expect(made.map((n) => n.userId)).toEqual([insider.id]);
  });

  test('every notice made about it keeps to its people, by its subject or its payload', async () => {
    const world = await privateBoardWorld();
    const { admin, guest } = world.outsiders;
    const { insider } = world.insiders;
    const { db } = await getHarness();
    const base = {
      workspaceId: world.workspace.id,
      actorId: world.owner.id,
      kind: 'assignment',
      entityType: 'issue',
      entityId: world.issue.id,
      payload: { issueId: world.issue.id, issueTitle: SECRET_TITLE },
    };
    await notify(
      db,
      [admin, guest, insider].map((person) => ({
        ...base,
        userId: person.id,
        dedupeKey: `test:${person.id}`,
      })),
    );
    // About something else, naming the issue only in its payload.
    await notify(db, [
      {
        ...base,
        kind: 'review_chase',
        entityType: 'proposal',
        entityId: world.owner.id,
        userId: admin.id,
        dedupeKey: 'test:payload',
      },
    ]);
    const made = await noticesFor([admin.id, guest.id, insider.id]);
    expect(made.map((n) => n.userId)).toEqual([insider.id]);
  });

  test('someone taken off it no longer finds its notices in their inbox', async () => {
    const world = await privateBoardWorld();
    const { insider } = world.insiders;
    await commentOnSecret(world, `Before you go @${await usernameOf(insider)}`);
    const before = await request('/notifications', { actor: insider });
    expect(before.body).toContain(world.issue.id);

    const off = await request(
      `/workspaces/${world.workspace.id}/projects/${world.board.id}/people/${insider.id}`,
      { method: 'DELETE', actor: world.owner },
    );
    expect(off.statusCode).toBe(200);
    const after = await request('/notifications', { actor: insider });
    expect(after.statusCode).toBe(200);
    expectNothingOf(world, after.body, 'inbox after removal');
  });
});

describe('search', () => {
  test('finds the private board’s issues and comments for its people only', async () => {
    const world = await privateBoardWorld();
    const path = `/workspaces/${world.workspace.id}/search`;
    for (const caller of outsiderCallers(world)) {
      for (const q of ['Plover', 'Marmoset']) {
        const found = await request(`${path}?q=${q}`, caller.options);
        expect([caller.label, found.statusCode]).toEqual([caller.label, 200]);
        expectNothingOf(world, found.body, `${caller.label} search ${q}`);
      }
      // The public board is still found.
      const open = await request(`${path}?q=pelican`, caller.options);
      expect(open.body).toContain('Public pelican');
    }
    for (const caller of insiderCallers(world)) {
      const found = await request(`${path}?q=Plover`, caller.options);
      expect([caller.label, found.body.includes(SECRET_TITLE)]).toEqual([caller.label, true]);
      const said = await request(`${path}?q=Marmoset`, caller.options);
      expect([caller.label, said.body.includes(world.comment.id)]).toEqual([caller.label, true]);
    }
  });
});

describe('Sapha', () => {
  const calls = (...made: { name: string; input: unknown }[]): AgentStep => ({
    text: '',
    calls: made.map((call, i) => ({ id: `call-${agentCalls.length}-${i}`, ...call })),
    cut: false,
  });
  const says = (text: string): AgentStep => ({ text, calls: [], cut: false });

  /** Ask Sapha as `actor` with every looking tool, and return what the tools said. */
  async function looked(world: World, actor: Actor) {
    const ws = `/workspaces/${world.workspace.id}`;
    setAgent([
      calls(
        { name: 'search_issues', input: { query: 'Plover' } },
        { name: 'search_issues', input: {} },
        { name: 'get_issue', input: { key: 'HUSH-1' } },
        { name: 'running_cycles', input: {} },
      ),
      calls(
        { name: 'releases', input: {} },
        { name: 'my_work', input: {} },
        { name: 'triage', input: {} },
      ),
      says('Done.'),
    ]);
    const asked = await request(`${ws}/sapha/conversations`, {
      method: 'POST',
      actor,
      payload: { text: 'what is going on?' },
    });
    expect(asked.statusCode).toBe(201);
    await runSapha();
    // What each tool said, both steps: the key asked for is echoed back, so left out.
    return JSON.stringify([agentCalls[1]?.turns.at(-1), agentCalls[2]?.turns.at(-1)]).replace(
      'No issue HUSH-1 in this workspace',
      'No issue (asked) in this workspace',
    );
  }

  test('looks only where the person asking may read', async () => {
    const world = await privateBoardWorld();
    const ws = `/workspaces/${world.workspace.id}`;
    const on = await request(`${ws}/assist`, {
      method: 'PUT',
      actor: world.owner,
      payload: { enabled: true },
    });
    expect(on.statusCode).toBeLessThan(300);

    const outside = await looked(world, world.outsiders.member);
    expect(outside).not.toBe('null');
    expectNothingOf(world, outside, 'Sapha as an outsider');
    expect(outside).toContain('No issue (asked)');
    expect(outside).toContain('Public pelican');

    const inside = await looked(world, world.insiders.insider);
    expect(inside).toContain(SECRET_TITLE);
  });
});
