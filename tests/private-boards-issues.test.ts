import { afterAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { comments, issues } from '@robis/database';
import { eq } from 'drizzle-orm';
import { closeHarness, getHarness, request, resetDatabase, setSuggestions } from './harness.ts';
import {
  expectNothingOf,
  insiderCallers,
  outsiderCallers,
  privateBoardWorld,
  SECRET_COMMENT,
  SECRET_KEY,
  SECRET_TITLE,
  type World,
} from './private-board-fixture.ts';

/**
 * Private boards, issue by issue: every route that reads or changes one
 * issue, its comments, files, links and history, and the links from a
 * public board's issues to a private board's. Someone not on the board
 * gets what they would get for an issue that is not there, and never its
 * title, key, words or ids; someone on it works as before.
 */

// Each test builds a workspace of nine people and agents, then asks many routes.
setDefaultTimeout(60_000);

beforeEach(resetDatabase);
afterAll(closeHarness);

/** A public issue tied to the private one every way an issue can be. */
async function tieOpenToSecret(world: World) {
  const { workspace, owner, issue, open, openIssue } = world;
  const base = `/workspaces/${workspace.id}`;
  const blocked = await request(`${base}/issues/${openIssue.id}/blocked-by`, {
    method: 'POST',
    actor: owner,
    payload: { blockerId: issue.id },
  });
  expect(blocked.statusCode).toBeLessThan(300);
  const related = await request(`${base}/issues/${openIssue.id}/related`, {
    method: 'POST',
    actor: owner,
    payload: { otherId: issue.id },
  });
  expect(related.statusCode).toBeLessThan(300);
  // A second public issue marked a copy of the private one.
  const copy = await request(`${base}/projects/${open.id}/issues`, {
    method: 'POST',
    actor: owner,
    payload: { title: 'Public copy' },
  });
  const copyId = copy.json().issue.id as string;
  const marked = await request(`${base}/issues/${copyId}/duplicate-of`, {
    method: 'POST',
    actor: owner,
    payload: { duplicateOfId: issue.id },
  });
  expect(marked.statusCode).toBeLessThan(300);
  // And the open board waits on the private one.
  const waits = await request(`${base}/projects/${open.id}/dependencies`, {
    method: 'POST',
    actor: owner,
    payload: { blockerId: world.board.id },
  });
  expect(waits.statusCode).toBeLessThan(300);
  return { copyId };
}

describe('reading one issue of a private board', () => {
  test('outsiders get nothing of it; its people read it all', async () => {
    const world = await privateBoardWorld();
    const { workspace, board, issue } = world;
    const base = `/workspaces/${workspace.id}`;
    const reads = [
      `/issues/${issue.id}/comments`,
      `/issues/${issue.id}/attachments`,
      `/issues/${issue.id}/history`,
      `/issues/${issue.id}/discussion`,
      `/issue-keys/${SECRET_KEY}-${issue.number}`,
      `/issues/${issue.id}/blocks`,
      `/issues/${issue.id}/related`,
      `/issues/${issue.id}/approval`,
      `/issues/${issue.id}/proposals`,
      `/issues/${issue.id}/pull-requests`,
      `/issues/${issue.id}/time`,
      `/issues/${issue.id}/triage/similar?q=Plover`,
      `/projects/${board.id}/blocked`,
      `/projects/${board.id}/graph`,
      `/projects/${board.id}/dependencies`,
      `/projects/${board.id}/triage`,
      `/projects/${board.id}/asked-for`,
      '/insights/triage',
    ];
    for (const caller of outsiderCallers(world)) {
      for (const path of reads) {
        const response = await request(`${base}${path}`, caller.options);
        expect([caller.label, path, response.statusCode < 500]).toEqual([caller.label, path, true]);
        expectNothingOf(world, response.body, `${caller.label} ${path}`);
      }
    }
    for (const caller of insiderCallers(world)) {
      const said = await request(`${base}/issues/${issue.id}/comments`, caller.options);
      expect(said.body).toContain(SECRET_COMMENT);
      const byKey = await request(
        `${base}/issue-keys/${SECRET_KEY}-${issue.number}`,
        caller.options,
      );
      expect([caller.label, byKey.statusCode]).toEqual([caller.label, 200]);
      const history = await request(`${base}/issues/${issue.id}/history`, caller.options);
      expect([caller.label, history.statusCode]).toEqual([caller.label, 200]);
    }
  });

  test('a missing issue and a private one read the same', async () => {
    const world = await privateBoardWorld();
    const base = `/workspaces/${world.workspace.id}`;
    const missing = crypto.randomUUID();
    for (const path of ['', '/history', '/blocks', '/related', '/approval', '/attachments']) {
      const hidden = await request(`${base}/issues/${world.issue.id}${path}`, {
        actor: world.outsiders.member,
      });
      const gone = await request(`${base}/issues/${missing}${path}`, {
        actor: world.outsiders.member,
      });
      expect([path, hidden.statusCode, hidden.json()]).toEqual([
        path,
        gone.statusCode,
        gone.json(),
      ]);
    }
  });

  test('the duplicate finder never names one to someone not on its board', async () => {
    const world = await privateBoardWorld();
    const base = `/workspaces/${world.workspace.id}`;
    setSuggestions([
      { id: world.issue.id, title: SECRET_TITLE, score: 0.9 },
      { id: world.openIssue.id, title: 'Public pelican', score: 0.8 },
    ]);
    for (const caller of outsiderCallers(world)) {
      const response = await request(`${base}/issues/suggestions?title=Plover`, caller.options);
      expectNothingOf(world, response.body, `${caller.label} suggestions`);
      expect(response.body).toContain('Public pelican');
    }
    const inside = await request(`${base}/issues/suggestions?title=Plover`, { actor: world.owner });
    expect(inside.body).toContain(SECRET_TITLE);
  });
});

describe('links from a public board to a private one', () => {
  test('are left out for outsiders and shown to the board’s people', async () => {
    const world = await privateBoardWorld();
    const { copyId } = await tieOpenToSecret(world);
    const { workspace, open, openIssue } = world;
    const base = `/workspaces/${workspace.id}`;
    const reads = [
      `/issues/${openIssue.id}`,
      `/issues/${openIssue.id}/blocks`,
      `/issues/${openIssue.id}/related`,
      `/issues/${copyId}`,
      `/projects/${open.id}/graph`,
      `/projects/${open.id}/blocked`,
      `/projects/${open.id}/dependencies`,
      `/projects/${open.id}/asked-for`,
    ];
    for (const caller of outsiderCallers(world)) {
      for (const path of reads) {
        const response = await request(`${base}${path}`, caller.options);
        expect([caller.label, path, response.statusCode]).toEqual([caller.label, path, 200]);
        expectNothingOf(world, response.body, `${caller.label} ${path}`);
      }
    }
    const blocks = await request(`${base}/issues/${openIssue.id}/blocks`, { actor: world.owner });
    expect(blocks.body).toContain(SECRET_TITLE);
    const copy = await request(`${base}/issues/${copyId}`, { actor: world.insiders.insider });
    expect(copy.body).toContain(SECRET_TITLE);
    const waits = await request(`${base}/projects/${open.id}/dependencies`, {
      actor: world.insiders.insideGuest,
    });
    expect(waits.body).toContain('Hush Board');
  });
});

describe('changing a private board’s issue from outside', () => {
  test('every write answers as for an issue that is not there', async () => {
    const world = await privateBoardWorld();
    const { workspace, issue, comment, openIssue, open } = world;
    const base = `/workspaces/${workspace.id}`;
    const writes = [
      { method: 'POST', path: `/issues/${issue.id}/comments`, payload: { body: 'Hello' } },
      { method: 'PATCH', path: `/comments/${comment.id}`, payload: { body: 'Edited' } },
      { method: 'DELETE', path: `/comments/${comment.id}` },
      { method: 'PUT', path: `/comments/${comment.id}/reactions/thumbs_up` },
      { method: 'PUT', path: `/comments/${comment.id}/pin` },
      { method: 'POST', path: `/issues/${issue.id}/duplicate` },
      {
        method: 'POST',
        path: `/issues/${openIssue.id}/duplicate-of`,
        payload: { duplicateOfId: issue.id },
      },
      {
        method: 'POST',
        path: `/issues/${openIssue.id}/blocked-by`,
        payload: { blockerId: issue.id },
      },
      { method: 'POST', path: `/issues/${openIssue.id}/related`, payload: { otherId: issue.id } },
      {
        method: 'POST',
        path: `/issues/${issue.id}/time`,
        payload: { minutes: 30, spentOn: '2026-12-01' },
      },
      {
        method: 'POST',
        path: '/reminders',
        payload: { about: 'issue', id: issue.id, at: new Date(Date.now() + 3_600_000) },
      },
      {
        method: 'POST',
        path: `/issues/${issue.id}/sub-issues/from-list`,
        payload: { titles: ['Sneaky part'] },
      },
      {
        method: 'POST',
        path: `/projects/${open.id}/dependencies`,
        payload: { blockerId: world.board.id },
      },
    ] as const;
    for (const caller of outsiderCallers(world)) {
      for (const write of writes) {
        const response = await request(`${base}${write.path}`, {
          ...caller.options,
          method: write.method,
          ...('payload' in write ? { payload: write.payload } : {}),
        });
        // Refused one way or another (a guest may lack the permission first), never done.
        expect([caller.label, write.path, response.statusCode >= 400]).toEqual([
          caller.label,
          write.path,
          true,
        ]);
        expectNothingOf(world, response.body, `${caller.label} ${write.method} ${write.path}`);
      }
    }
    const { db } = await getHarness();
    const [still] = await db.select().from(comments).where(eq(comments.id, comment.id));
    expect(still?.body).toBe(SECRET_COMMENT);
  });

  test('a bulk change skips it as not found', async () => {
    const world = await privateBoardWorld();
    const response = await request(`/workspaces/${world.workspace.id}/issues/bulk`, {
      method: 'POST',
      actor: world.outsiders.admin,
      payload: {
        issueIds: [world.issue.id, world.openIssue.id],
        change: { kind: 'priority', priority: 'URGENT' },
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().skipped).toEqual([{ id: world.issue.id, reason: 'not_found' }]);
    expect(response.json().changed).toEqual([world.openIssue.id]);
    const { db } = await getHarness();
    const [secret] = await db.select().from(issues).where(eq(issues.id, world.issue.id));
    expect(secret?.priority).not.toBe('URGENT');
  });

  test('its people change it as before', async () => {
    const world = await privateBoardWorld();
    const base = `/workspaces/${world.workspace.id}`;
    const said = await request(`${base}/issues/${world.issue.id}/comments`, {
      method: 'POST',
      actor: world.insiders.insideGuest,
      payload: { body: 'Inside word' },
    });
    expect(said.statusCode).toBe(201);
    const logged = await request(`${base}/issues/${world.issue.id}/time`, {
      method: 'POST',
      actor: world.insiders.insider,
      payload: { minutes: 15, spentOn: '2026-12-01' },
    });
    expect(logged.statusCode).toBe(201);
    const bulk = await request(`${base}/issues/bulk`, {
      method: 'POST',
      actor: world.insiders.insider,
      payload: { issueIds: [world.issue.id], change: { kind: 'priority', priority: 'HIGH' } },
    });
    expect(bulk.json().changed).toEqual([world.issue.id]);
  });
});
