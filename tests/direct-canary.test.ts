import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import { DIGEST_HOUR_UTC, scanDigests, WORKSPACE_EXPORT_JOB } from '@robis/database';
import { WEBHOOK_EVENT_NAMES } from '@robis/shared';
import { localDiskStorage, readZip } from '@robis/storage';
import { sql } from 'drizzle-orm';
import { directWorkspace, joined, say, sendPicture, startWith } from './direct-harness.ts';
import {
  type Actor,
  closeHarness,
  createProject,
  getHarness,
  getMailer,
  MEDIA_ROOT,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * A canary: a direct message holding a word written nowhere else, and an
 * issue's key. Then every other surface is read, as an admin and as the
 * owner, and none may hold the word or mention the message: search,
 * exports, the trail and activity, the Decisions page, its search and a
 * decision (which refuses the message as a source), an issue's In chat list, the year in
 * review, catch-up, rooms' insights, the inbox, mail, webhook deliveries.
 * Last, every table but the direct ones is read row by row as text, which
 * catches a surface nobody thought to list.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

/** Written only in the direct message. */
const CANARY = 'quixoticcanary';

const quiet = { error() {} };

async function runExports() {
  const { db } = await getHarness();
  const storage = localDiskStorage(MEDIA_ROOT);
  await runApiJobs(db, 'test-runner', quiet, {
    [WORKSPACE_EXPORT_JOB]: (payload) => runExportJob(db, storage, payload),
  });
}

/** The workspace export, as its admin downloads it, unpacked into one text. */
async function exported(admin: Actor, workspaceId: string): Promise<string> {
  const asked = await request(`/workspaces/${workspaceId}/exports`, {
    method: 'POST',
    actor: admin,
  });
  expect(asked.statusCode).toBe(202);
  await runExports();
  const link = await request(`/workspaces/${workspaceId}/exports/${asked.json().export.id}/link`, {
    method: 'POST',
    actor: admin,
  });
  const got = await request((link.json().url as string).replace(/^\/api/, ''), { actor: admin });
  expect(got.statusCode).toBe(200);
  const entries = readZip(new Uint8Array(got.rawPayload), 10_000_000);
  expect(entries.some((entry) => entry.name === 'messages.jsonl')).toBe(true);
  return entries
    .map((entry) => `${entry.name}\n${new TextDecoder().decode(entry.data)}`)
    .join('\n');
}

/** Every public table but the direct ones, each row as text, that holds `word`. */
async function tablesHolding(word: string): Promise<string[]> {
  const { ownerDb } = await getHarness();
  const tables = (await ownerDb.execute(
    sql`select table_name from information_schema.tables
        where table_schema = 'public' and table_type = 'BASE TABLE'
          and table_name not like 'direct\\_%'
          and table_name <> '__drizzle_migrations'`,
  )) as unknown as { table_name: string }[];
  const holding: string[] = [];
  for (const { table_name: table } of tables) {
    const [row] = (await ownerDb.execute(
      sql`select count(*)::int as n from ${sql.identifier(table)} t where t::text ilike ${`%${word}%`}`,
    )) as unknown as { n: number }[];
    if ((row?.n ?? 0) > 0) holding.push(table);
  }
  return holding;
}

describe('a direct message never shows anywhere else', () => {
  test('no other surface holds its words, read as an admin and as the owner', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const admin = await joined(owner, workspace.id, 'Admin', 'ADMIN');
    const project = await createProject(owner, workspace.id);
    const issue = (
      await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title: 'Fix the login' },
      })
    ).json().issue as { id: string; key: string };
    const hook = await request(`/workspaces/${workspace.id}/webhooks`, {
      method: 'POST',
      actor: owner,
      payload: { url: 'https://hooks.example.com/robis', events: WEBHOOK_EVENT_NAMES },
    });
    expect(hook.statusCode).toBe(201);

    const id = await startWith(sam, workspace.id, ana);
    const words = `${CANARY} about ${issue.key}, @${ana.username} @${admin.username}`;
    const message = await say(sam, workspace.id, id, words);
    // Everything that can happen to a message, so each has its chance to leak.
    await request(`/workspaces/${workspace.id}/direct/${id}/messages`, {
      method: 'POST',
      actor: ana,
      payload: { body: `${CANARY} back at you`, replyToId: message.id },
    });
    await request(`/workspaces/${workspace.id}/direct-messages/${message.id}`, {
      method: 'PATCH',
      actor: sam,
      payload: { body: `${words} (edited)` },
    });
    const base = `/workspaces/${workspace.id}/direct-messages/${message.id}`;
    await request(`${base}/reactions/love`, { method: 'PUT', actor: ana });
    await request(`${base}/pin`, { method: 'PUT', actor: ana });
    const sentPicture = await sendPicture(sam, workspace.id, id);
    expect(sentPicture.statusCode).toBe(201);
    const pictureId = sentPicture.json().message.id as string;

    // A positive control: the participants do read it, find it, and take it away.
    const read = await request(`/workspaces/${workspace.id}/direct/${id}/messages`, { actor: ana });
    expect(read.body).toContain(CANARY);
    const directSearch = `/workspaces/${workspace.id}/direct/search?q=${CANARY}`;
    expect((await request(directSearch, { actor: ana })).body).toContain(CANARY);
    const link = await request(`/workspaces/${workspace.id}/direct/download`, {
      method: 'POST',
      actor: ana,
    });
    const download = await request((link.json().url as string).replace(/^\/api/, ''), {
      actor: ana,
    });
    expect(download.body).toContain(CANARY);
    // Searching their own direct messages, the admin and the owner find nothing.
    for (const reader of [admin, owner]) {
      expect((await request(directSearch, { actor: reader })).json().results).toEqual([]);
    }

    // A decision never takes the direct message, or its conversation, as where it came from.
    const decisions = `/workspaces/${workspace.id}/decisions`;
    for (const refId of [message.id, id]) {
      for (const kind of ['message', 'thread', 'reply', 'comment'] as const) {
        const tried = await request(decisions, {
          method: 'POST',
          actor: sam,
          payload: {
            title: 'From a direct message',
            statement: 'We will',
            sources: [{ kind, refId }],
          },
        });
        expect({ kind, status: tried.statusCode }).toEqual({ kind, status: 400 });
      }
    }
    const decided = await request(decisions, {
      method: 'POST',
      actor: sam,
      payload: { title: 'Ship on Fridays', statement: 'We ship on Fridays', ownerId: sam.id },
    });
    expect(decided.statusCode).toBe(201);
    const decisionId = decided.json().decision.id as string;
    const addDirect = await request(`${decisions}/${decisionId}/sources`, {
      method: 'POST',
      actor: sam,
      payload: { kind: 'message', refId: message.id },
    });
    expect(addDirect.statusCode).toBe(400);
    expect(
      (await request(`${decisions}/${decisionId}/decide`, { method: 'POST', actor: sam }))
        .statusCode,
    ).toBe(200);

    const since = new Date(Date.now() - 86_400_000).toISOString();
    const surfaces = [
      decisions,
      `${decisions}?q=${CANARY}`,
      `${decisions}/${decisionId}`,
      `${decisions}/${decisionId}/sources`,
      `/workspaces/${workspace.id}/decisions-linked?kind=message&refId=${message.id}`,
      `/workspaces/${workspace.id}/search?q=${CANARY}`,
      `/workspaces/${workspace.id}/audit/events`,
      `/workspaces/${workspace.id}/activity`,
      `/workspaces/${workspace.id}/issues/${issue.id}/discussion`,
      `/workspaces/${workspace.id}/my-year`,
      `/workspaces/${workspace.id}/today`,
      `/workspaces/${workspace.id}/feed`,
      `/workspaces/${workspace.id}/channel-reads`,
      `/workspaces/catch-up?since=${encodeURIComponent(since)}`,
      '/workspaces/overview',
      '/notifications',
    ];
    const general = (await request(`/workspaces/${workspace.id}/channels`, { actor: owner })).json()
      .channels[0].id as string;
    surfaces.push(`/workspaces/${workspace.id}/channels/${general}/insights`);

    for (const reader of [admin, owner, ana, sam]) {
      for (const path of surfaces) {
        const got = await request(path, { actor: reader });
        expect({ path, ok: got.statusCode < 500 }).toEqual({ path, ok: true });
        // Search says back what was asked; what it found is the question.
        const body = path.includes('/search?') ? JSON.stringify(got.json().results) : got.body;
        expect({ path, holds: body.includes(CANARY) }).toEqual({ path, holds: false });
        expect({ path, names: body.includes(message.id) }).toEqual({ path, names: false });
        expect({ path, picture: body.includes(pictureId) }).toEqual({ path, picture: false });
      }
    }

    const everything = await exported(admin, workspace.id);
    expect(everything).not.toContain(CANARY);
    expect(everything).not.toContain(message.id);
    expect(everything).not.toContain(pictureId);
    expect(everything).not.toContain(`direct/${workspace.id}`);

    // The day's mail, rendered: who wrote, never what.
    const { workerDb } = await getHarness();
    const digestHour = String(DIGEST_HOUR_UTC).padStart(2, '0');
    await scanDigests(workerDb, new Date(`2026-11-20T${digestHour}:30:00Z`));
    const mailer = await getMailer();
    expect(mailer.sent.some((mail) => mail.text.includes('sent you a message'))).toBe(true);
    expect(JSON.stringify(mailer.sent)).not.toContain(CANARY);
    expect(JSON.stringify(mailer.sent)).not.toContain(issue.key);

    // The sweep itself works: a word said in a room is found where rooms keep words.
    await request(`/workspaces/${workspace.id}/channels/${general}/messages`, {
      method: 'POST',
      actor: sam,
      payload: { body: 'roomcontrolword' },
    });
    expect(await tablesHolding('roomcontrolword')).toContain('messages');
    expect(await tablesHolding(CANARY)).toEqual([]);
    expect(await tablesHolding(message.id)).toEqual([]);
    expect(await tablesHolding(pictureId)).toEqual([]);
  });
});
