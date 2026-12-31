import { afterAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { auditEvents, riskIssues } from '@robis/database';
import { RISK_ISSUES_MAX } from '@robis/shared';
import { asc, eq, sql } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  closeHarness,
  createProject,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';
import { added, type Office, office } from './risks-fixture.ts';

/**
 * Issues that reduce a risk: members, admins and owners link an issue of
 * the workspace they can open, at most 50 to a risk; the risk's page lists
 * each with its key, title, state and assignee, or only that it is hidden
 * for one on a private board the reader is not on. An issue's page lists
 * the risks it reduces. An issue deleted to the Trash takes its links with
 * it and brings them back when restored.
 */

setDefaultTimeout(60_000);
beforeEach(resetDatabase);
afterAll(closeHarness);

type Linked =
  | {
      state: 'open' | 'done' | 'canceled';
      id: string;
      key: string;
      title: string;
      assignee: { name: string } | null;
    }
  | { state: 'hidden' };

type Issue = { id: string; key: string; number: number };

/** The register's office, an open board and a private board Ana is on and Ben is not. */
async function world() {
  const s = await office();
  const board = await createProject(s.owner, s.workspaceId, 'Works');
  const made = await request(`${s.ws}/projects`, {
    method: 'POST',
    actor: s.owner,
    payload: { name: 'Hush Board', key: 'HUSH', private: true },
  });
  expect(made.statusCode).toBe(201);
  const hush = made.json().project as { id: string; key: string };
  const joined = await request(`${s.ws}/projects/${hush.id}/people`, {
    method: 'POST',
    actor: s.owner,
    payload: { userId: s.ana.id },
  });
  expect(joined.statusCode).toBe(200);
  const risk = await added(s, s.ana, { title: 'Supplier fails', likelihood: 3, impact: 4 });
  return { ...s, board, hush, risk };
}

type World = Awaited<ReturnType<typeof world>>;

async function file(s: Office, actor: Actor, projectId: string, body: object): Promise<Issue> {
  const made = await request(`${s.ws}/projects/${projectId}/issues`, {
    method: 'POST',
    actor,
    payload: body,
  });
  expect(made.statusCode).toBe(201);
  return made.json().issue as Issue;
}

/** As a person, or as the agent when `actor` is null. */
const as = (s: Office, actor: Actor | null) => (actor ? { actor } : { headers: s.agent.headers });

function link(s: World, actor: Actor | null, issueId: string, riskId = s.risk.id, ws = s.ws) {
  return request(`${ws}/risks/${riskId}/issues`, {
    method: 'POST',
    payload: { issueId },
    ...as(s, actor),
  });
}

function unlink(s: World, actor: Actor | null, issueId: string, riskId = s.risk.id) {
  return request(`${s.ws}/risks/${riskId}/issues/${issueId}`, {
    method: 'DELETE',
    ...as(s, actor),
  });
}

async function linkedOn(s: World, actor: Actor, riskId = s.risk.id): Promise<Linked[]> {
  const got = await request(`${s.ws}/risks/${riskId}`, { actor });
  expect(got.statusCode).toBe(200);
  return got.json().risk.issues as Linked[];
}

async function risksOfIssue(s: World, actor: Actor, issueId: string) {
  const got = await request(`${s.ws}/issues/${issueId}`, { actor });
  expect(got.statusCode).toBe(200);
  return got.json().issue.risks as { id: string; key: string; title: string; status: string }[];
}

/** The trail's link entries, oldest first. */
async function trail() {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ type: auditEvents.eventType, payload: auditEvents.payload })
    .from(auditEvents)
    .where(sql`${auditEvents.eventType} like 'risk.issue_%'`)
    .orderBy(asc(auditEvents.seq));
  return rows.map((row) => ({ type: row.type, ...JSON.parse(String(row.payload)) }));
}

/** `count` issues on the board, written straight in, each linked to the risk. */
async function fill(s: World, count: number) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb.execute<{ id: string }>(sql`
    insert into issues (workspace_id, project_id, number, title, position, created_by)
    select ${s.workspaceId}, ${s.board.id}, 1000 + g, 'Filler ' || g,
           'a' || lpad(g::text, 4, '0'), ${s.owner.id}
      from generate_series(1, ${count}) g
    returning id`);
  const ids = [...rows].map((row) => row.id);
  await ownerDb
    .insert(riskIssues)
    .values(ids.map((issueId) => ({ riskId: s.risk.id, issueId, workspaceId: s.workspaceId })));
  return ids;
}

describe('linking an issue', () => {
  test('a member links one; the risk lists it with its key, title, state and assignee', async () => {
    const s = await world();
    const issue = await file(s, s.ben, s.board.id, { title: 'Find a second supplier' });
    const assigned = await request(`${s.ws}/issues/${issue.id}`, {
      method: 'PATCH',
      actor: s.ben,
      payload: { assigneeId: s.ben.id },
    });
    expect(assigned.statusCode).toBe(200);
    expect((await link(s, s.ben, issue.id)).statusCode).toBe(204);
    expect(await linkedOn(s, s.guest)).toEqual([
      {
        state: 'open',
        id: issue.id,
        key: issue.key,
        title: 'Find a second supplier',
        assignee: { name: 'Ben' },
      },
    ]);
    const done = await request(`${s.ws}/issues/${issue.id}`, {
      method: 'PATCH',
      actor: s.ben,
      payload: { status: 'DONE' },
    });
    expect(done.statusCode).toBe(200);
    expect((await linkedOn(s, s.ana))[0]).toMatchObject({ state: 'done' });
  });

  test('linking it twice is once, and the trail has it once, by keys only', async () => {
    const s = await world();
    const issue = await file(s, s.ben, s.board.id, { title: 'Find a second supplier' });
    expect((await link(s, s.ana, issue.id)).statusCode).toBe(204);
    expect((await link(s, s.ben, issue.id)).statusCode).toBe(204);
    expect(await linkedOn(s, s.ana)).toHaveLength(1);
    expect(await trail()).toEqual([
      {
        type: 'risk.issue_linked',
        key: 'RISK-1',
        issueKey: issue.key,
        projectId: s.board.id,
      },
    ]);
  });

  test('unlinking takes it off and leaves the issue; unlinking again changes nothing', async () => {
    const s = await world();
    const issue = await file(s, s.ben, s.board.id, { title: 'Find a second supplier' });
    await link(s, s.ana, issue.id);
    expect((await unlink(s, s.admin, issue.id)).statusCode).toBe(204);
    expect((await unlink(s, s.admin, issue.id)).statusCode).toBe(204);
    expect(await linkedOn(s, s.ana)).toEqual([]);
    expect((await request(`${s.ws}/issues/${issue.id}`, { actor: s.ana })).statusCode).toBe(200);
    expect((await trail()).map((entry) => entry.type)).toEqual([
      'risk.issue_linked',
      'risk.issue_unlinked',
    ]);
  });

  test('an issue of another workspace, or none, is not found', async () => {
    const s = await world();
    const theirs = await request(`${s.elsewhere}/projects`, {
      method: 'POST',
      actor: s.stranger,
      payload: { name: 'Theirs' },
    });
    const board = theirs.json().project as { id: string };
    const filed = await request(`${s.elsewhere}/projects/${board.id}/issues`, {
      method: 'POST',
      actor: s.stranger,
      payload: { title: 'Their issue' },
    });
    expect((await link(s, s.ana, filed.json().issue.id)).statusCode).toBe(404);
    expect((await link(s, s.ana, 'not-a-uuid')).statusCode).toBe(404);
    expect((await link(s, s.ana, crypto.randomUUID())).statusCode).toBe(404);
    expect(await linkedOn(s, s.ana)).toEqual([]);
  });

  test('a risk of another workspace is not found', async () => {
    const s = await world();
    const issue = await file(s, s.ben, s.board.id, { title: 'Find a second supplier' });
    const theirs = await added(
      s,
      s.stranger,
      { title: 'Theirs', likelihood: 1, impact: 1 },
      s.elsewhere,
    );
    expect((await link(s, s.ana, issue.id, theirs.id)).statusCode).toBe(404);
    expect((await link(s, s.stranger, issue.id, theirs.id, s.elsewhere)).statusCode).toBe(404);
  });

  test.each([
    ['a guest links', 'guest', 'link'],
    ['an agent links', null, 'link'],
    ['a guest unlinks', 'guest', 'unlink'],
    ['an agent unlinks', null, 'unlink'],
  ] as const)('refused when %s', async (_why, who, what) => {
    const s = await world();
    const issue = await file(s, s.ben, s.board.id, { title: 'Find a second supplier' });
    if (what === 'unlink') await link(s, s.ana, issue.id);
    const actor = who === 'guest' ? s.guest : null;
    const answer =
      what === 'link' ? await link(s, actor, issue.id) : await unlink(s, actor, issue.id);
    expect(answer.statusCode).toBe(403);
    expect(await linkedOn(s, s.ana)).toHaveLength(what === 'link' ? 0 : 1);
  });

  test(`at most ${RISK_ISSUES_MAX} to a risk; one already linked still answers yes`, async () => {
    const s = await world();
    const [first] = await fill(s, RISK_ISSUES_MAX);
    const more = await file(s, s.ben, s.board.id, { title: 'One too many' });
    const refused = await link(s, s.ana, more.id);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('too_many_issues');
    expect((await link(s, s.ana, first!)).statusCode).toBe(204);
    expect(await linkedOn(s, s.ana)).toHaveLength(RISK_ISSUES_MAX);
  });
});

describe('private boards', () => {
  test('an issue the linker cannot open is not found, never named', async () => {
    const s = await world();
    const secret = await file(s, s.ana, s.hush.id, { title: 'Plover zephyr quince' });
    const refused = await link(s, s.ben, secret.id);
    expect(refused.statusCode).toBe(404);
    expect(refused.body).not.toContain('Plover');
    expect(refused.body).not.toContain('HUSH');
    expect(await linkedOn(s, s.ana)).toEqual([]);
  });

  test('linked by someone on the board, it is hidden from a reader who is not', async () => {
    const s = await world();
    const secret = await file(s, s.ana, s.hush.id, { title: 'Plover zephyr quince' });
    expect((await link(s, s.ana, secret.id)).statusCode).toBe(204);
    expect(await linkedOn(s, s.ana)).toMatchObject([{ state: 'open', key: secret.key }]);
    for (const reader of [s.ben, s.guest, s.admin]) {
      const got = await request(`${s.ws}/risks/${s.risk.id}`, { actor: reader });
      expect(got.json().risk.issues).toEqual([{ state: 'hidden' }]);
      expect(got.body).not.toContain('Plover');
      expect(got.body).not.toContain('HUSH');
    }
    // Nor can they take it off: what they cannot open is not theirs to unlink.
    expect((await unlink(s, s.ben, secret.id)).statusCode).toBe(204);
    expect(await linkedOn(s, s.ana)).toHaveLength(1);
    // The trail keeps the link from an admin not on the board.
    const page = await request(`${s.ws}/audit/events`, { actor: s.admin });
    expect(page.statusCode).toBe(200);
    expect(page.body).not.toContain('risk.issue_linked');
    expect(page.body).not.toContain(secret.key);
  });
});

describe('an issue’s page', () => {
  test('lists the risks it reduces, by key, to anyone who may open the issue', async () => {
    const s = await world();
    const second = await added(s, s.ben, { title: 'Hall floods', likelihood: 2, impact: 5 });
    const issue = await file(s, s.ben, s.board.id, { title: 'Find a second supplier' });
    await link(s, s.ben, issue.id, second.id);
    await link(s, s.ben, issue.id);
    expect(await risksOfIssue(s, s.guest, issue.id)).toEqual([
      { id: s.risk.id, key: 'RISK-1', title: 'Supplier fails', status: 'open' },
      { id: second.id, key: 'RISK-2', title: 'Hall floods', status: 'open' },
    ]);
    const other = await file(s, s.ben, s.board.id, { title: 'Unrelated' });
    expect(await risksOfIssue(s, s.ana, other.id)).toEqual([]);
  });
});

describe('making an issue for a risk', () => {
  test('one filed with the risk is linked as it is filed', async () => {
    const s = await world();
    const issue = await file(s, s.ben, s.board.id, {
      title: 'Reduce RISK-1: Supplier fails',
      riskId: s.risk.id,
    });
    expect(await linkedOn(s, s.ana)).toMatchObject([{ id: issue.id, key: issue.key }]);
    expect(await risksOfIssue(s, s.ben, issue.id)).toMatchObject([{ key: 'RISK-1' }]);
    expect((await trail()).map((entry) => entry.type)).toEqual(['risk.issue_linked']);
  });

  test.each([
    ['a guest', 'guest'],
    ['an agent', null],
  ] as const)('refused to %s, and nothing is filed', async (_who, who) => {
    const s = await world();
    const filed = await request(`${s.ws}/projects/${s.board.id}/issues`, {
      method: 'POST',
      payload: { title: 'Reduce RISK-1', riskId: s.risk.id },
      ...as(s, who === 'guest' ? s.guest : null),
    });
    expect(filed.statusCode).toBe(403);
    const list = await request(`${s.ws}/projects/${s.board.id}/issues`, { actor: s.owner });
    expect(list.json().issues).toEqual([]);
  });

  test('a risk not in the workspace is not found, and nothing is filed', async () => {
    const s = await world();
    const filed = await request(`${s.ws}/projects/${s.board.id}/issues`, {
      method: 'POST',
      actor: s.ana,
      payload: { title: 'Reduce it', riskId: crypto.randomUUID() },
    });
    expect(filed.statusCode).toBe(404);
    const list = await request(`${s.ws}/projects/${s.board.id}/issues`, { actor: s.owner });
    expect(list.json().issues).toEqual([]);
  });
});

describe('the Trash', () => {
  test('an issue deleted drops out of the risk, and comes back linked when restored', async () => {
    const s = await world();
    const issue = await file(s, s.ben, s.board.id, { title: 'Find a second supplier' });
    await link(s, s.ana, issue.id);
    const gone = await request(`${s.ws}/issues/${issue.id}`, { method: 'DELETE', actor: s.ben });
    expect(gone.statusCode).toBe(204);
    expect(await linkedOn(s, s.ana)).toEqual([]);
    const back = await request(`${s.ws}/trash/${issue.id}/restore`, {
      method: 'POST',
      actor: s.ben,
    });
    expect(back.statusCode).toBe(200);
    expect(await linkedOn(s, s.ana)).toMatchObject([{ id: issue.id, key: issue.key }]);
    expect(await risksOfIssue(s, s.ana, issue.id)).toMatchObject([{ key: 'RISK-1' }]);
  });

  test('restored once its risk is full, it comes back without the link', async () => {
    const s = await world();
    const issue = await file(s, s.ben, s.board.id, { title: 'Find a second supplier' });
    await link(s, s.ana, issue.id);
    await request(`${s.ws}/issues/${issue.id}`, { method: 'DELETE', actor: s.ben });
    await fill(s, RISK_ISSUES_MAX);
    const back = await request(`${s.ws}/trash/${issue.id}/restore`, {
      method: 'POST',
      actor: s.ben,
    });
    expect(back.statusCode).toBe(200);
    expect(await risksOfIssue(s, s.ana, issue.id)).toEqual([]);
    expect(await linkedOn(s, s.ana)).toHaveLength(RISK_ISSUES_MAX);
  });
});

describe('deleting an account', () => {
  test('leaves the links it made, no longer saying by whom', async () => {
    const s = await world();
    const issue = await file(s, s.ben, s.board.id, { title: 'Find a second supplier' });
    await link(s, s.ben, issue.id);
    const left = await request('/auth/me', {
      method: 'DELETE',
      actor: s.ben,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(left.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select({ issueId: riskIssues.issueId, linkedBy: riskIssues.linkedBy })
      .from(riskIssues)
      .where(eq(riskIssues.riskId, s.risk.id));
    expect(rows).toEqual([{ issueId: issue.id, linkedBy: null }]);
    expect(await linkedOn(s, s.ana)).toMatchObject([{ id: issue.id }]);
  });
});
