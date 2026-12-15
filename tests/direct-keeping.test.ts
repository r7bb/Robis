import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { loggableUrl } from '@robis/api/tracing';
import { directDownloads, directMessages, directReports, jobs } from '@robis/database';
import { directRetentionHandler } from '@robis/worker/direct-retention';
import { eq, sql } from 'drizzle-orm';
import {
  bodiesIn,
  directWorkspace,
  joined,
  say,
  sendPicture,
  startWith,
} from './direct-harness.ts';
import {
  ACTOR_PASSWORD,
  type Actor,
  closeHarness,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * What is kept of direct messages, and how a person finds and takes their
 * own (slice 6): search over your conversations alone, a download by a
 * link that works once, the owner's retention period, and what deleting
 * an account takes with it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Hit = { messageId: string; conversationId: string; parts: { text: string; match: boolean }[] };

async function search(actor: Actor, workspaceId: string, q: string) {
  const response = await request(
    `/workspaces/${workspaceId}/direct/search?q=${encodeURIComponent(q)}`,
    { actor },
  );
  expect(response.statusCode).toBe(200);
  return response.json().results as Hit[];
}

async function downloadLink(actor: Actor, workspaceId: string) {
  const response = await request(`/workspaces/${workspaceId}/direct/download`, {
    method: 'POST',
    actor,
  });
  expect(response.statusCode).toBe(201);
  // The address is the web app's; the API serves it without the prefix.
  return (response.json().url as string).replace(/^\/api/, '');
}

async function setRetention(actor: Actor, workspaceId: string, days: number | null) {
  return request(`/workspaces/${workspaceId}/direct-retention`, {
    method: 'PUT',
    actor,
    payload: { days },
  });
}

/** Make a message look `days` old. */
async function age(messageId: string, days: number) {
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(directMessages)
    .set({ createdAt: sql`now() - make_interval(days => ${days})` })
    .where(eq(directMessages.id, messageId));
}

async function runRetention() {
  const { workerDb } = await getHarness();
  await directRetentionHandler()({}, { db: workerDb });
}

async function purgesQueued() {
  const { ownerDb } = await getHarness();
  return (
    await ownerDb.select({ payload: jobs.payload }).from(jobs).where(eq(jobs.kind, 'storage.purge'))
  ).flatMap((job) => (JSON.parse(job.payload) as { keys: string[] }).keys);
}

describe('search', () => {
  test('search finds your own words, and nobody else’s', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, id, 'The lighthouse budget is due Friday');
    await say(ana, workspace.id, id, 'Nothing to see here');
    const other = await startWith(owner, workspace.id, ana);
    await say(owner, workspace.id, other, 'A lighthouse of our own');

    const hits = await search(sam, workspace.id, 'lighthouse');
    expect(hits.map((hit) => hit.conversationId)).toEqual([id]);
    expect(hits[0]!.parts.some((part) => part.match && /lighthouse/i.test(part.text))).toBe(true);
    // Ana is in both: the latest first.
    expect((await search(ana, workspace.id, 'lighthouse')).map((h) => h.conversationId)).toEqual([
      other,
      id,
    ]);

    // Someone in neither finds nothing, an admin included.
    const admin = await joined(owner, workspace.id, 'Admin', 'ADMIN');
    expect(await search(admin, workspace.id, 'lighthouse')).toEqual([]);
    // And workspace search never holds direct messages.
    const everywhere = await request(`/workspaces/${workspace.id}/search?q=lighthouse`, {
      actor: owner,
    });
    expect(everywhere.statusCode).toBe(200);
    expect(everywhere.body).not.toContain('lighthouse budget');
    expect(everywhere.body).not.toContain('our own');
  });

  test('search leaves out conversations you left and people you blocked', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const pair = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, pair, 'marmalade from the pair');
    const group = await startWith(owner, workspace.id, sam, ana);
    await say(sam, workspace.id, group, 'marmalade in the group');
    await say(owner, workspace.id, group, 'marmalade from the owner');

    await request(`/workspaces/${workspace.id}/direct/${pair}/leave`, {
      method: 'POST',
      actor: ana,
    });
    await request(`/workspaces/${workspace.id}/direct/blocks/${sam.id}`, {
      method: 'PUT',
      actor: ana,
    });
    const hits = await search(ana, workspace.id, 'marmalade');
    expect(hits.map((hit) => hit.conversationId)).toEqual([group]);
    expect(hits).toHaveLength(1);
  });

  test('search refuses an empty query, and takes any punctuation as text', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, id, 'quoted words');
    const empty = await request(`/workspaces/${workspace.id}/direct/search?q=%20`, { actor: sam });
    expect(empty.statusCode).toBe(400);
    expect(await search(sam, workspace.id, `"zebra ' ) & | ! :* \\`)).toEqual([]);
    expect(await search(sam, workspace.id, '"quoted words"')).toHaveLength(1);
  });
});

describe('downloading your own messages', () => {
  test('a download link works once, for its maker alone', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, id, 'Take this with you');
    await sendPicture(ana, workspace.id, id);
    const elsewhere = await startWith(owner, workspace.id, ana);
    await say(owner, workspace.id, elsewhere, 'Not for Sam');

    const url = await downloadLink(sam, workspace.id);
    // Someone else with the address gets the 404 anything else does.
    expect((await request(url, { actor: ana })).statusCode).toBe(404);
    // Another site may not spend it.
    const crossSite = await request(url, {
      actor: sam,
      headers: { 'sec-fetch-site': 'cross-site' },
    });
    expect(crossSite.statusCode).toBe(404);
    // Nor may a HEAD.
    expect((await request(url, { method: 'HEAD' as 'GET', actor: sam })).statusCode).toBe(404);

    const got = await request(url, { actor: sam });
    expect(got.statusCode).toBe(200);
    expect(got.headers['content-disposition']).toContain('attachment');
    expect(got.headers['cache-control']).toBe('private, no-store');
    const file = got.json() as {
      conversations: {
        id: string;
        with: string[];
        messages: { author: string; body: string; picture: boolean }[];
      }[];
    };
    expect(file.conversations.map((c) => c.id)).toEqual([id]);
    expect(file.conversations[0]!.with).toEqual(['Ana']);
    expect(file.conversations[0]!.messages.map((m) => [m.author, m.body, m.picture])).toEqual([
      ['Sam', 'Take this with you', false],
      ['Ana', '', true],
    ]);
    expect(got.body).not.toContain('Not for Sam');
    expect(got.body).not.toContain('direct/');

    // Spent.
    expect((await request(url, { actor: sam })).statusCode).toBe(404);
  });

  test('a download link stops working once its minutes are up, and a new one replaces it', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    await startWith(sam, workspace.id, ana);
    const first = await downloadLink(sam, workspace.id);
    const second = await downloadLink(sam, workspace.id);
    expect((await request(first, { actor: sam })).statusCode).toBe(404);

    const { ownerDb } = await getHarness();
    await ownerDb.update(directDownloads).set({ expiresAt: sql`now() - interval '1 second'` });
    expect((await request(second, { actor: sam })).statusCode).toBe(404);
    // The hourly sweep forgets it.
    await runRetention();
    expect(await ownerDb.select().from(directDownloads)).toEqual([]);
  });
});

describe('retention', () => {
  test('only an owner sets how long direct messages are kept, and the trail says so', async () => {
    const { owner, workspace, sam } = await directWorkspace();
    const admin = await joined(owner, workspace.id, 'Admin', 'ADMIN');
    expect((await setRetention(sam, workspace.id, 30)).statusCode).toBe(403);
    expect((await setRetention(admin, workspace.id, 30)).statusCode).toBe(403);
    expect((await setRetention(owner, workspace.id, 0)).statusCode).toBe(400);
    expect((await setRetention(owner, workspace.id, 3651)).statusCode).toBe(400);

    const set = await setRetention(owner, workspace.id, 30);
    expect(set.statusCode).toBe(200);
    expect(set.json().directRetentionDays).toBe(30);
    const read = await request(`/workspaces/${workspace.id}`, { actor: sam });
    expect(read.json().workspace.directRetentionDays).toBe(30);
    const trail = await request(`/workspaces/${workspace.id}/audit/events`, { actor: owner });
    expect(trail.body).toContain('workspace.direct_retention');

    expect((await setRetention(owner, workspace.id, null)).json().directRetentionDays).toBeNull();
  });

  test('retention deletes messages past the period within the hour, pictures and all', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const old = await say(sam, workspace.id, id, 'From long ago');
    const sent = await sendPicture(sam, workspace.id, id);
    const oldPicture = sent.json().message as { id: string };
    await say(ana, workspace.id, id, 'From today');
    await age(old.id, 40);
    await age(oldPicture.id, 40);

    // No period: nothing goes.
    await runRetention();
    expect(await bodiesIn(ana, workspace.id, id)).toEqual(['From long ago', '', 'From today']);

    await setRetention(owner, workspace.id, 30);
    await runRetention();
    expect(await bodiesIn(ana, workspace.id, id)).toEqual(['From today']);
    expect(await bodiesIn(sam, workspace.id, id)).toEqual(['From today']);
    expect((await purgesQueued()).some((key) => key.startsWith(`direct/${workspace.id}/`))).toBe(
      true,
    );
    // Run again: nothing more to do.
    await runRetention();
    expect(await bodiesIn(ana, workspace.id, id)).toEqual(['From today']);
  });

  test('retention takes the notice of a message it deleted unread', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const message = await say(sam, workspace.id, id, 'Unread and old');
    const notices = async () =>
      (
        (await request('/notifications', { actor: ana })).json().notifications as {
          kind: string;
        }[]
      ).filter((n) => n.kind === 'direct_message');
    expect(await notices()).toHaveLength(1);
    await age(message.id, 10);
    await setRetention(owner, workspace.id, 7);
    await runRetention();
    expect(await notices()).toEqual([]);
  });
});

describe('retention of reports', () => {
  /** A report of `message` by `reporter`, resolved `resolvedDaysAgo` days ago if given. */
  async function reportOf(
    reporter: Actor,
    workspaceId: string,
    messageId: string,
    resolvedDaysAgo: number | null,
  ) {
    const made = await request(`/workspaces/${workspaceId}/direct-messages/${messageId}/report`, {
      method: 'POST',
      actor: reporter,
      payload: {},
    });
    expect(made.statusCode).toBe(201);
    const id = made.json().reportId as string;
    if (resolvedDaysAgo !== null) {
      const { ownerDb } = await getHarness();
      await ownerDb
        .update(directReports)
        .set({ resolvedAt: sql`now() - make_interval(days => ${resolvedDaysAgo})` })
        .where(eq(directReports.id, id));
    }
    return id;
  }

  async function reportIds() {
    const { ownerDb } = await getHarness();
    return (await ownerDb.select({ id: directReports.id }).from(directReports)).map((r) => r.id);
  }

  test('resolved reports age out at the retention period; open ones stay', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const words = await say(sam, workspace.id, id, 'Reported words');
    const open = await reportOf(ana, workspace.id, words.id, null);
    const recent = await reportOf(ana, workspace.id, words.id, 2);
    const old = await reportOf(ana, workspace.id, words.id, 8);
    await setRetention(owner, workspace.id, 7);
    await runRetention();
    const left = await reportIds();
    expect(left.sort()).toEqual([open, recent].sort());
    expect(left).not.toContain(old);
  });

  test('with no retention period, resolved reports go 90 days after they were resolved', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const words = await say(sam, workspace.id, id, 'Reported words');
    const kept = await reportOf(ana, workspace.id, words.id, 30);
    await reportOf(ana, workspace.id, words.id, 91);
    await runRetention();
    expect(await reportIds()).toEqual([kept]);
  });

  test('the worker cannot read the words of a direct message', async () => {
    const { workerDb } = await getHarness();
    const refused = async (query: ReturnType<typeof sql>) => {
      try {
        await workerDb.execute(query);
        return null;
      } catch (error) {
        return String((error as { cause?: unknown }).cause ?? error);
      }
    };
    expect(await refused(sql`select body from direct_messages limit 1`)).toContain(
      'permission denied',
    );
    expect(await refused(sql`select messages from direct_reports limit 1`)).toContain(
      'permission denied',
    );
  });
});

describe('deleting an account', () => {
  test('deleting an account deletes that person’s direct messages and ends their conversations', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const pair = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, pair, 'Sam wrote this');
    await say(ana, workspace.id, pair, 'Ana answered');
    await sendPicture(sam, workspace.id, pair);
    const group = await startWith(owner, workspace.id, sam, ana);
    const groupWord = await say(owner, workspace.id, group, 'Owner in the group');
    await say(sam, workspace.id, group, 'Sam in the group');
    await request(`/workspaces/${workspace.id}/direct-messages/${groupWord.id}/reactions/ok`, {
      method: 'PUT',
      actor: sam,
    });
    // Ana blocks Sam; Sam reports the owner, ticking one of his own words before it.
    const third = await startWith(sam, workspace.id, owner);
    const samBefore = await say(sam, workspace.id, third, 'Sam before the report');
    const ownersWord = await say(owner, workspace.id, third, 'The reported words');
    const reported = await request(
      `/workspaces/${workspace.id}/direct-messages/${ownersWord.id}/report`,
      { method: 'POST', actor: sam, payload: { includeIds: [samBefore.id] } },
    );
    expect(reported.statusCode).toBe(201);
    // And Ana reports Sam.
    const samsWord = await say(sam, workspace.id, group, 'Something unkind');
    expect(
      (
        await request(`/workspaces/${workspace.id}/direct-messages/${samsWord.id}/report`, {
          method: 'POST',
          actor: ana,
          payload: {},
        })
      ).statusCode,
    ).toBe(201);
    await request(`/workspaces/${workspace.id}/direct/blocks/${sam.id}`, {
      method: 'PUT',
      actor: ana,
    });

    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: sam,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);

    // Their words are gone; the others' stay.
    expect(await bodiesIn(ana, workspace.id, pair)).toEqual(['Ana answered']);
    expect(await bodiesIn(ana, workspace.id, group)).toEqual(['Owner in the group']);
    // The pair is read-only; the group, with two left in it, is not.
    const pairNow = await request(`/workspaces/${workspace.id}/direct/${pair}`, { actor: ana });
    expect(pairNow.json().conversation.readOnly).toBe(true);
    const groupNow = await request(`/workspaces/${workspace.id}/direct/${group}`, { actor: ana });
    expect(groupNow.json().conversation.readOnly).toBe(false);
    // Their reaction went.
    const read = await request(`/workspaces/${workspace.id}/direct/${group}/messages`, {
      actor: owner,
    });
    expect(read.json().messages[0].reactions).toEqual([]);
    // Their picture is queued for removal.
    expect((await purgesQueued()).some((key) => key.startsWith(`direct/${workspace.id}/`))).toBe(
      true,
    );

    const { ownerDb } = await getHarness();
    const rows = await ownerDb.select().from(directMessages);
    expect(rows.some((row) => row.authorId === sam.id)).toBe(false);
    // The report about them went; the one they made stays, without their own words in it.
    const reports = await ownerDb.select().from(directReports);
    expect(reports).toHaveLength(1);
    expect(reports[0]!.reporterId).toBeNull();
    expect(reports[0]!.messages.map((m) => m.body)).toEqual(['The reported words']);
    const leftovers = await ownerDb.execute(
      sql`select count(*)::int as n from direct_blocks where blocked_id = ${sam.id} or blocker_id = ${sam.id}`,
    );
    expect((leftovers as unknown as { n: number }[])[0]!.n).toBe(0);
  });
});

describe('the logs', () => {
  test('a download link and a search of direct messages are kept out of the logs', () => {
    expect(loggableUrl(`/workspaces/w1/direct/download/${'A'.repeat(43)}`)).toBe(
      '/workspaces/w1/direct/download/[token]',
    );
    expect(loggableUrl('/workspaces/w1/direct/search?q=private%20words')).toBe(
      '/workspaces/w1/direct/search?[query]',
    );
    expect(loggableUrl('/workspaces/w1/direct')).toBe('/workspaces/w1/direct');
  });
});
