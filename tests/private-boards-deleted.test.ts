import { afterAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import {
  auditEvents,
  jobs,
  WORKSPACE_EXPORT_JOB,
  WORKSPACE_WEBHOOK_JOB,
  webhookDeliveries,
} from '@robis/database';
import { localDiskStorage, readZip } from '@robis/storage';
import { workspaceWebhookHandler } from '@robis/worker/workspace-webhook';
import { eq, sql } from 'drizzle-orm';
import { closeHarness, getHarness, MEDIA_ROOT, request, resetDatabase } from './harness.ts';
import {
  privateBoardWorld,
  SECRET_BOARD,
  SECRET_COMMENT,
  SECRET_TITLE,
  type World,
} from './private-board-fixture.ts';

/**
 * What a private board leaves behind once it, or what was on it, is gone:
 * its issues in the Trash, its lines in the trail and the activity feed,
 * and a webhook's delivery about a deleted issue. Nobody who was not on
 * the board reads any of it; something whose board cannot be found in a
 * workspace with a private board is shown to nobody. Documents on a
 * private board stay out of the trail for those not on it.
 */

setDefaultTimeout(60_000);
beforeEach(resetDatabase);
afterAll(closeHarness);

const ws = (world: World) => `/workspaces/${world.workspace.id}`;

type Actor = World['owner'];

async function read(world: World, path: string, actor: Actor) {
  const got = await request(`${ws(world)}${path}`, { actor });
  expect([path, got.statusCode]).toEqual([path, 200]);
  return got.body;
}

/** The words and ids of the board's issue, which no outsider may read. */
function expectNoIssue(world: World, body: string, where: string) {
  for (const secret of [SECRET_TITLE, SECRET_COMMENT, world.issue.id, world.comment.id]) {
    expect([where, secret, body.includes(secret)]).toEqual([where, secret, false]);
  }
}

async function deleteIssue(world: World) {
  const gone = await request(`${ws(world)}/issues/${world.issue.id}`, {
    method: 'DELETE',
    actor: world.owner,
  });
  expect(gone.statusCode).toBeLessThan(300);
}

async function deleteBoard(world: World) {
  const gone = await request(`${ws(world)}/projects/${world.board.id}`, {
    method: 'DELETE',
    actor: world.owner,
  });
  expect(gone.statusCode).toBeLessThan(300);
}

async function addHook(world: World, actor: Actor) {
  const made = await request(`${ws(world)}/webhooks`, {
    method: 'POST',
    actor,
    payload: { url: 'https://hooks.example.com/robis', events: ['issue.deleted'] },
  });
  expect(made.statusCode).toBe(201);
  return made.json().webhook.id as string;
}

/** Runs each queued delivery once, as the worker would, and says how each ended. */
async function deliverAll() {
  const { workerDb, ownerDb } = await getHarness();
  const handler = workspaceWebhookHandler({
    refuse: async () => null,
    fetcher: async () => new Response(null, { status: 200 }),
  });
  const queued = await ownerDb.select().from(jobs).where(eq(jobs.kind, WORKSPACE_WEBHOOK_JOB));
  for (const job of queued) {
    const payload = typeof job.payload === 'string' ? JSON.parse(job.payload) : job.payload;
    await handler(payload, { db: workerDb });
    await ownerDb.delete(jobs).where(eq(jobs.id, job.id));
  }
  const rows = await ownerDb.select().from(webhookDeliveries);
  return new Map(rows.map((row) => [row.webhookId, row.status]));
}

describe('a deleted issue of a private board', () => {
  test('is in the Trash of its people only, and a webhook tells only them', async () => {
    const world = await privateBoardWorld();
    const outsiderHook = await addHook(world, world.outsiders.admin);
    const insiderHook = await addHook(world, world.owner);
    await deleteIssue(world);

    expectNoIssue(world, await read(world, '/trash', world.outsiders.admin), 'outsider trash');
    expect(await read(world, '/trash', world.owner)).toContain(SECRET_TITLE);

    const outcome = await deliverAll();
    expect(outcome.get(outsiderHook)).toBe('skipped');
    expect(outcome.get(insiderHook)).toBe('delivered');
  });
});

describe('a deleted private board', () => {
  test('leaves its Trash, trail and activity to those who were on it', async () => {
    const world = await privateBoardWorld();
    const outsiderHook = await addHook(world, world.outsiders.admin);
    await deleteIssue(world);
    await deleteBoard(world);
    const { admin } = world.outsiders;

    expectNoIssue(world, await read(world, '/trash', admin), 'outsider trash');
    expect(await read(world, '/trash', world.owner)).toContain(SECRET_TITLE);

    for (const path of ['/audit/events', '/activity']) {
      const body = await read(world, path, admin);
      expectNoIssue(world, body, `outsider ${path}`);
      // The board's own deletion names it, and is its people's alone.
      expect([path, body.includes(SECRET_BOARD)]).toEqual([path, false]);
    }
    expect(await read(world, '/audit/events', world.owner)).toContain(world.issue.id);

    // Its issue's deletion has no board to show any more: nobody's webhook hears of it.
    expect((await deliverAll()).get(outsiderHook)).toBe('skipped');
  });

  test('a later board with the same key does not take over its trail', async () => {
    const world = await privateBoardWorld();
    await deleteBoard(world);
    const again = await request(`${ws(world)}/projects`, {
      method: 'POST',
      actor: world.owner,
      payload: { name: 'Open again', key: world.board.key },
    });
    expect(again.statusCode).toBe(201);
    const body = await read(world, '/audit/events', world.outsiders.admin);
    expectNoIssue(world, body, 'outsider trail after the key came back');
    expect(body).toContain('Open again');
  });
});

describe('a document on a private board', () => {
  test('stays out of the trail and activity of those not on it', async () => {
    const world = await privateBoardWorld();
    const title = `${SECRET_TITLE} notes`;
    const made = await request(`${ws(world)}/documents`, {
      method: 'POST',
      actor: world.owner,
      payload: { title, projectId: world.board.id },
    });
    expect(made.statusCode).toBe(201);
    const documentId = made.json().document.id as string;
    const said = await request(`${ws(world)}/documents/${documentId}/comments`, {
      method: 'POST',
      actor: world.owner,
      payload: { body: 'A word on it', anchor: null },
    });
    expect(said.statusCode).toBeLessThan(500);

    for (const path of ['/audit/events', '/activity']) {
      const body = await read(world, path, world.outsiders.admin);
      expect([path, body.includes(title), body.includes(documentId)]).toEqual([path, false, false]);
    }
    expect(await read(world, '/audit/events', world.owner)).toContain(documentId);

    // Deleted, its old lines have no board to go by: hidden, not shown to all.
    const gone = await request(`${ws(world)}/documents/${documentId}`, {
      method: 'DELETE',
      actor: world.owner,
    });
    expect(gone.statusCode).toBeLessThan(300);
    for (const path of ['/audit/events', '/activity']) {
      const body = await read(world, path, world.outsiders.admin);
      expect([path, body.includes(title)]).toEqual([path, false]);
    }
  });
});

describe('an entry whose payload is not JSON', () => {
  test('does not break the trail or the activity feed', async () => {
    const world = await privateBoardWorld();
    const { ownerDb } = await getHarness();
    await ownerDb.insert(auditEvents).values({
      workspaceId: world.workspace.id,
      entityType: 'issue',
      entityId: crypto.randomUUID(),
      eventType: 'issue.updated',
      payload: '{not json',
      seq: sql`(select coalesce(max(seq), 0) + 1 from audit_events where workspace_id = ${world.workspace.id})`,
      hash: 'legacy',
    });
    for (const path of ['/audit/events', '/activity']) {
      await read(world, path, world.outsiders.admin);
      await read(world, path, world.owner);
    }
  });
});

/** The workspace export as `actor` asks for it, every file as one text. */
async function exportAs(world: World, actor: Actor) {
  const { db } = await getHarness();
  const asked = await request(`${ws(world)}/exports`, { method: 'POST', actor });
  expect(asked.statusCode).toBe(202);
  await runApiJobs(
    db,
    'test-runner',
    { error() {} },
    {
      [WORKSPACE_EXPORT_JOB]: (payload) => runExportJob(db, localDiskStorage(MEDIA_ROOT), payload),
    },
  );
  const link = await request(`${ws(world)}/exports/${asked.json().export.id}/link`, {
    method: 'POST',
    actor,
  });
  const got = await request((link.json().url as string).replace(/^\/api/, ''), { actor });
  expect(got.statusCode).toBe(200);
  return readZip(new Uint8Array(got.rawPayload), 50_000_000)
    .map((entry) => `${entry.name}\n${new TextDecoder().decode(entry.data)}`)
    .join('\n');
}

describe('the workspace export by an admin not on a private board', () => {
  test('leaves out its decisions, rules aimed at it, and the words of its people’s rules', async () => {
    const world = await privateBoardWorld();
    const { owner, board } = world;
    const decided = await request(`${ws(world)}/decisions`, {
      method: 'POST',
      actor: owner,
      payload: {
        title: `${SECRET_TITLE} decision`,
        statement: 'We keep it quiet',
        projectId: board.id,
        options: [{ label: 'Marmot option' }],
      },
    });
    expect(decided.statusCode).toBe(201);
    const rule = (name: string, projectId: string, title: string) =>
      request(`${ws(world)}/automations`, {
        method: 'POST',
        actor: owner,
        payload: {
          name,
          trigger: 'schedule',
          schedule: { every: 'day', time: '09:00', timeZone: 'UTC' },
          action: { kind: 'file_issue', projectId, title },
        },
      });
    expect((await rule('Aimed in', board.id, 'Into the hush')).statusCode).toBe(201);
    expect((await rule('Aimed out', world.open.id, 'Quail quorum')).statusCode).toBe(201);

    const outside = await exportAs(world, world.outsiders.admin);
    for (const secret of [SECRET_TITLE, board.id, 'Marmot option', 'Aimed in', 'Quail quorum']) {
      expect([secret, outside.includes(secret)]).toEqual([secret, false]);
    }
    // The maker is on the private board: their other rule keeps its name, not its words.
    expect(outside).toContain('Aimed out');
    const inside = await exportAs(world, owner);
    for (const kept of [`${SECRET_TITLE} decision`, 'Aimed in', 'Quail quorum']) {
      expect(inside).toContain(kept);
    }
  });
});
