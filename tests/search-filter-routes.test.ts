import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { documents, issues, messages } from '@robis/database';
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
import {
  privateBoardWorld,
  SECRET_COMMENT,
  SECRET_KEY,
  SECRET_TITLE,
} from './private-board-fixture.ts';

/**
 * Search filters through the API: each one narrows what is found, a filter
 * alone lists the newest first, a name that matches no one is searched as a
 * word, and no filter ever shows what the searcher could not see without
 * it: another workspace, a private board they are not on, or past a guest’s
 * reach.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Hit = { kind: string; id: string; title: string; channelId: string | null };
type Found = { results: Hit[]; filters: { kind: string; value: string }[] };

async function find(actor: Actor, workspaceId: string, q: string, extra = ''): Promise<Found> {
  const response = await request(
    `/workspaces/${workspaceId}/search?q=${encodeURIComponent(q)}${extra}`,
    { actor },
  );
  if (response.statusCode !== 200) throw new Error(`${q}: ${response.statusCode} ${response.body}`);
  return response.json();
}

const titles = (found: Found) => found.results.map((hit) => `${hit.kind}:${hit.title}`).sort();

async function post<T>(actor: Actor, url: string, payload: unknown, key: string) {
  const response = await request(url, { method: 'POST', actor, payload });
  if (response.statusCode !== 201)
    throw new Error(`${url}: ${response.statusCode} ${response.body}`);
  return response.json()[key] as T & { id: string };
}

/** Two people, two boards and two rooms, each saying "walrus" somewhere. */
async function world() {
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  const workspace = await createWorkspace(ana);
  await addMember(ana, workspace.id, ben, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const web = await createProject(ana, workspace.id, 'Web');
  const api = await createProject(ana, workspace.id, 'Api');

  const anaIssue = await post<{ number: number }>(
    ana,
    `${ws}/projects/${web.id}/issues`,
    { title: 'Walrus on the web', assigneeId: ben.id },
    'issue',
  );
  const benIssue = await post(
    ben,
    `${ws}/projects/${api.id}/issues`,
    { title: 'Walrus in the api', status: 'DONE' },
    'issue',
  );
  await post(
    ben,
    `${ws}/issues/${anaIssue.id}/comments`,
    { body: 'Walrus comment by Ben' },
    'comment',
  );
  await post(
    ana,
    `${ws}/issues/${benIssue.id}/comments`,
    { body: 'Walrus comment by Ana' },
    'comment',
  );

  const ops = await post(ana, `${ws}/channels`, { name: 'ops' }, 'channel');
  const random = await post(ana, `${ws}/channels`, { name: 'random' }, 'channel');
  await post(
    ana,
    `${ws}/channels/${ops.id}/messages`,
    { body: 'Walrus said by Ana in ops' },
    'message',
  );
  await post(
    ben,
    `${ws}/channels/${random.id}/messages`,
    { body: 'Walrus said by Ben' },
    'message',
  );

  const space = await post(ana, `${ws}/spaces`, { name: 'Desk' }, 'space');
  const thread = await post(
    ben,
    `${ws}/spaces/${space.id}/threads`,
    { kind: 'discussion', title: 'Walrus thread by Ben', body: '' },
    'thread',
  );
  await post(
    ana,
    `${ws}/space-threads/${thread.id}/replies`,
    { body: 'Walrus reply by Ana' },
    'reply',
  );
  await post(
    ben,
    `${ws}/meetings`,
    {
      title: 'Walrus meeting by Ben',
      startsAt: new Date(Date.now() + 86_400_000).toISOString(),
    },
    'meeting',
  );
  const { db } = await getHarness();
  await db
    .insert(documents)
    .values({ workspaceId: workspace.id, title: 'Walrus document by Ana', createdBy: ana.id });

  return { ana, ben, workspace, ws, web, api, anaIssue, benIssue, ops, random };
}

describe('each filter narrows', () => {
  test('from: what a person wrote, of every kind; from:me is the searcher', async () => {
    const w = await world();
    const byBen = await find(w.ana, w.workspace.id, `walrus from:@${w.ben.username}`);
    expect(titles(byBen)).toEqual([
      'comment:Walrus on the web',
      'issue:Walrus in the api',
      'meeting:Walrus meeting by Ben',
      'message:#random',
      'thread:Walrus thread by Ben',
    ]);
    expect(byBen.filters).toEqual([{ kind: 'from', value: w.ben.username }]);

    const mine = await find(w.ana, w.workspace.id, 'walrus from:me');
    expect(titles(mine)).toEqual([
      'comment:Walrus in the api',
      'document:Walrus document by Ana',
      'issue:Walrus on the web',
      'message:#ops',
      'reply:Walrus thread by Ben',
    ]);
  });

  test('in: one room’s messages, and nothing else', async () => {
    const w = await world();
    const found = await find(w.ana, w.workspace.id, 'walrus in:#ops');
    expect(titles(found)).toEqual(['message:#ops']);
    expect(found.results[0]!.channelId).toBe(w.ops.id);
  });

  test('on: one board’s issues and their comments', async () => {
    const w = await world();
    const found = await find(w.ana, w.workspace.id, `walrus on:${w.web.key.toLowerCase()}`);
    expect(titles(found)).toEqual(['comment:Walrus on the web', 'issue:Walrus on the web']);
  });

  test('is: open or done issues', async () => {
    const w = await world();
    expect(titles(await find(w.ana, w.workspace.id, 'walrus is:open'))).toEqual([
      'issue:Walrus on the web',
    ]);
    expect(titles(await find(w.ana, w.workspace.id, 'walrus is:done'))).toEqual([
      'issue:Walrus in the api',
    ]);
  });

  test('assignee: issues assigned to a person, or to me', async () => {
    const w = await world();
    expect(titles(await find(w.ana, w.workspace.id, `walrus assignee:@${w.ben.username}`))).toEqual(
      ['issue:Walrus on the web'],
    );
    expect(titles(await find(w.ben, w.workspace.id, 'walrus assignee:me'))).toEqual([
      'issue:Walrus on the web',
    ]);
    expect(titles(await find(w.ana, w.workspace.id, 'walrus assignee:me'))).toEqual([]);
  });

  test('before, after and during: when it was made, in the searcher’s zone', async () => {
    const w = await world();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(issues)
      .set({ createdAt: new Date('2026-01-10T12:00:00Z') })
      .where(eq(issues.id, w.benIssue.id));
    await ownerDb
      .update(messages)
      .set({ createdAt: new Date('2026-01-20T12:00:00Z') })
      .where(eq(messages.channelId, w.ops.id));

    expect(titles(await find(w.ana, w.workspace.id, 'walrus before:2026-01-15'))).toEqual([
      'issue:Walrus in the api',
    ]);
    expect(
      titles(await find(w.ana, w.workspace.id, 'walrus after:2026-01-15 before:2026-02-01')),
    ).toEqual(['message:#ops']);
    // 2026-01-10 12:00 UTC is already the 11th in Auckland.
    expect(
      titles(
        await find(w.ana, w.workspace.id, 'walrus before:2026-01-11', '&timeZone=Pacific/Auckland'),
      ),
    ).toEqual([]);
    // And after the 10th there, though not in UTC.
    expect(
      titles(
        await find(w.ana, w.workspace.id, 'walrus after:2026-01-10', '&timeZone=Pacific/Auckland'),
      ),
    ).toContain('issue:Walrus in the api');
    expect(titles(await find(w.ana, w.workspace.id, 'walrus after:2026-01-10'))).not.toContain(
      'issue:Walrus in the api',
    );

    const today = titles(await find(w.ana, w.workspace.id, 'walrus during:today'));
    expect(today).not.toContain('issue:Walrus in the api');
    expect(today).not.toContain('message:#ops');
    expect(today).toContain('issue:Walrus on the web');
  });

  test('a zone the server does not know is read as UTC, not refused', async () => {
    const w = await world();
    const found = await find(w.ana, w.workspace.id, 'walrus during:month', '&timeZone=Mars/Base');
    expect(found.results.length).toBeGreaterThan(0);
  });

  test('filters together all hold', async () => {
    const w = await world();
    expect(
      titles(await find(w.ana, w.workspace.id, `walrus from:@${w.ben.username} on:${w.api.key}`)),
    ).toEqual(['issue:Walrus in the api']);
    // A room and a board: nothing is both a message and an issue.
    expect(titles(await find(w.ana, w.workspace.id, `in:#ops on:${w.web.key}`))).toEqual([]);
  });

  test('two of one filter are either', async () => {
    const w = await world();
    expect(titles(await find(w.ana, w.workspace.id, 'walrus in:#ops in:#random'))).toEqual([
      'message:#ops',
      'message:#random',
    ]);
  });
});

describe('a filter alone', () => {
  test('lists what it matches, newest first', async () => {
    const w = await world();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(messages)
      .set({ createdAt: new Date('2026-01-20T12:00:00Z') })
      .where(eq(messages.channelId, w.ops.id));
    const found = await find(w.ana, w.workspace.id, 'from:me in:#ops in:#random');
    expect(found.results.map((hit) => hit.title)).toEqual(['#ops']);
    const both = await find(w.ana, w.workspace.id, 'in:#ops in:#random');
    expect(both.results.map((hit) => hit.title)).toEqual(['#random', '#ops']);
    expect(both.results.every((hit) => Array.isArray((hit as { parts?: unknown }).parts))).toBe(
      true,
    );
  });
});

describe('anything not understood is a word', () => {
  test('an unknown filter, and a name that matches no one, are searched as words', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const board = await createProject(owner, workspace.id);
    const ws = `/workspaces/${workspace.id}`;
    await post(
      owner,
      `${ws}/projects/${board.id}/issues`,
      { title: 'Label bug in header' },
      'issue',
    );
    await post(
      owner,
      `${ws}/projects/${board.id}/issues`,
      { title: 'Ghostname shows up' },
      'issue',
    );

    const label = await find(owner, workspace.id, 'label:bug');
    expect(titles(label)).toEqual(['issue:Label bug in header']);
    const nobody = await find(owner, workspace.id, 'from:@ghostname');
    expect(nobody.filters).toEqual([]);
    expect(titles(nobody)).toEqual(['issue:Ghostname shows up']);
    // No such room or board either: searched as words, so nothing here.
    expect((await find(owner, workspace.id, 'in:#nowhere on:NOPE')).results).toEqual([]);
  });

  test('a filter that cannot be read is no error', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    for (const q of ['before:2026-02-30', 'is:', 'from:@', 'during:year', 'on:%', 'in:#?']) {
      const response = await request(
        `/workspaces/${workspace.id}/search?q=${encodeURIComponent(q)}`,
        { actor: owner },
      );
      expect(response.statusCode, q).toBe(200);
    }
  });
});

describe('a filter never shows more', () => {
  test('a username from another workspace matches no one here', async () => {
    const w = await world();
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    const theirRoom = await post(
      stranger,
      `/workspaces/${theirs.id}/channels`,
      { name: 'ops' },
      'channel',
    );
    await post(
      stranger,
      `/workspaces/${theirs.id}/channels/${theirRoom.id}/messages`,
      { body: 'Walrus from elsewhere' },
      'message',
    );

    const found = await find(w.ana, w.workspace.id, `walrus from:@${stranger.username}`);
    expect(found.filters).toEqual([]);
    expect(found.results.some((hit) => hit.channelId === theirRoom.id)).toBe(false);
    // A room of the same name, named here, is this workspace’s own #ops.
    const room = await find(w.ana, w.workspace.id, 'walrus in:#ops');
    expect(room.results.map((hit) => hit.channelId)).toEqual([w.ops.id]);
    // And their own search stays theirs.
    const theirsFound = await find(stranger, theirs.id, `walrus from:@${w.ana.username}`);
    expect(theirsFound.filters).toEqual([]);
    expect(theirsFound.results).toEqual([]);
  });

  test('a private board’s key and author reveal nothing to those not on it', async () => {
    const world = await privateBoardWorld();
    const word = SECRET_TITLE.split(' ')[0]!;
    const commentWord = SECRET_COMMENT.split(' ')[0]!;
    const outsiders = [world.outsiders.admin, world.outsiders.member, world.outsiders.guest];
    for (const outsider of outsiders) {
      for (const q of [
        `on:${SECRET_KEY}`,
        `${word} on:${SECRET_KEY}`,
        `from:@${world.owner.username}`,
        `${commentWord} from:@${world.owner.username}`,
        'is:open',
        'during:today',
        `assignee:@${world.owner.username}`,
      ]) {
        const found = await find(outsider, world.workspace.id, q);
        const said = JSON.stringify(found);
        expect(said.includes(world.issue.id), q).toBe(false);
        expect(said.includes(world.comment.id), q).toBe(false);
        expect(said.includes(SECRET_TITLE), q).toBe(false);
      }
      // The key is not a board they can see: it is searched as a word.
      expect((await find(outsider, world.workspace.id, `on:${SECRET_KEY}`)).filters).toEqual([]);
    }

    // Those on it find it by the same filters.
    const insider = await find(world.insiders.insider, world.workspace.id, `on:${SECRET_KEY}`);
    expect(insider.results.map((hit) => hit.id).sort()).toEqual(
      [world.issue.id, world.comment.id].sort(),
    );
  });

  test('a guest’s filters reach no further than their search', async () => {
    const world = await privateBoardWorld();
    const guest = world.insiders.insideGuest;
    const outsideGuest = world.outsiders.guest;
    const inside = await find(guest, world.workspace.id, `from:@${world.owner.username} is:open`);
    expect(inside.results.map((hit) => hit.id)).toContain(world.issue.id);
    const outside = await find(
      outsideGuest,
      world.workspace.id,
      `from:@${world.owner.username} is:open`,
    );
    expect(outside.results.map((hit) => hit.id)).not.toContain(world.issue.id);
    expect(outside.results.map((hit) => hit.id)).toContain(world.openIssue.id);
  });
});
