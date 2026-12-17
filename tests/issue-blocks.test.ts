import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Blocked by: an issue waits on another in its workspace, never itself and
 * never round a loop; a board knows which of its issues still wait, until
 * what they wait on is done; a guest may look but not link.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Related = { id: string; key: string; title: string; status: string };
type Blocks = { blockedBy: Related[]; blocking: Related[] };

async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const file = async (title: string) => {
    const made = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title },
    });
    return made.json().issue as { id: string };
  };
  return { owner, workspace, project, ws, file };
}

const link = (actor: Actor, ws: string, issueId: string, blockerId: string) =>
  request(`${ws}/issues/${issueId}/blocked-by`, { method: 'POST', actor, payload: { blockerId } });

describe('blocked by', () => {
  test('both sides list the link, and the board knows what still waits', async () => {
    const { owner, project, ws, file } = await board();
    const api = await file('Ship the API');
    const ui = await file('Ship the screen');
    const made = await link(owner, ws, ui.id, api.id);
    expect(made.statusCode).toBe(201);
    expect(made.json<Blocks>().blockedBy.map((r) => r.title)).toEqual(['Ship the API']);
    const other = (await request(`${ws}/issues/${api.id}/blocks`, { actor: owner })).json<Blocks>();
    expect(other.blocking.map((r) => r.id)).toEqual([ui.id]);

    const waiting = () =>
      request(`${ws}/projects/${project.id}/blocked`, { actor: owner }).then(
        (r) => r.json<{ issueIds: string[] }>().issueIds,
      );
    expect(await waiting()).toEqual([ui.id]);
    await request(`${ws}/issues/${api.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status: 'DONE' },
    });
    expect(await waiting()).toEqual([]);

    const removed = await request(`${ws}/issues/${ui.id}/blocked-by/${api.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(removed.json<Blocks>().blockedBy).toEqual([]);
  });

  test('never itself, and never round a loop however far', async () => {
    const { owner, ws, file } = await board();
    const [a, b, c] = [await file('A'), await file('B'), await file('C')];
    const self = await link(owner, ws, a.id, a.id);
    expect(self.statusCode).toBe(400);
    expect(self.json<{ error: string }>().error).toBe('self');
    expect((await link(owner, ws, b.id, a.id)).statusCode).toBe(201);
    expect((await link(owner, ws, c.id, b.id)).statusCode).toBe(201);
    const loop = await link(owner, ws, a.id, c.id);
    expect(loop.statusCode).toBe(409);
    expect(loop.json<{ error: string }>().error).toBe('blocks_loop');
    // Linking twice is one link.
    expect((await link(owner, ws, b.id, a.id)).json<Blocks>().blockedBy).toHaveLength(1);
  });

  test('another workspace’s issue is not found, and a guest may look but not link', async () => {
    const { owner, workspace, ws, file } = await board();
    const mine = await file('Mine');
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    const theirProject = await createProject(stranger, theirs.id);
    const foreign = (
      await request(`/workspaces/${theirs.id}/projects/${theirProject.id}/issues`, {
        method: 'POST',
        actor: stranger,
        payload: { title: 'Theirs' },
      })
    ).json().issue as { id: string };
    expect((await link(owner, ws, mine.id, foreign.id)).statusCode).toBe(404);

    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    const other = await file('Other');
    expect((await link(guest, ws, mine.id, other.id)).statusCode).toBe(403);
    expect((await request(`${ws}/issues/${mine.id}/blocks`, { actor: guest })).statusCode).toBe(
      200,
    );
  });
});

describe('blocked by, at the same moment', () => {
  test('two opposite links made at once leave one, never a loop', async () => {
    const { owner, ws, file } = await board();
    const [a, b] = [await file('A'), await file('B')];
    const [one, two] = await Promise.all([
      link(owner, ws, a.id, b.id),
      link(owner, ws, b.id, a.id),
    ]);
    expect([one.statusCode, two.statusCode].sort()).toEqual([201, 409]);
  });
});

describe('the board’s blocked filter', () => {
  test('blocked=yes lists what still waits, blocked=no the rest, as the mark says', async () => {
    const { owner, project, ws, file } = await board();
    const api = await file('Ship the API');
    const ui = await file('Ship the screen');
    const docs = await file('Write the docs');
    const notes = await file('Release notes');
    await link(owner, ws, ui.id, api.id);
    await link(owner, ws, notes.id, docs.id);
    // What notes waited on is done, so notes waits no longer.
    await request(`${ws}/issues/${docs.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status: 'DONE' },
    });

    const listed = async (blocked: string) =>
      (await request(`${ws}/projects/${project.id}/issues?blocked=${blocked}`, { actor: owner }))
        .json<{ issues: { title: string }[] }>()
        .issues.map((i) => i.title)
        .sort();
    expect(await listed('yes')).toEqual(['Ship the screen']);
    expect(await listed('no')).toEqual(['Release notes', 'Ship the API', 'Write the docs']);
    const marked = (await request(`${ws}/projects/${project.id}/blocked`, { actor: owner })).json<{
      issueIds: string[];
    }>().issueIds;
    expect(marked).toEqual([ui.id]);

    const refused = await request(`${ws}/projects/${project.id}/issues?blocked=maybe`, {
      actor: owner,
    });
    expect(refused.statusCode).toBe(400);
  });
});

describe('the board’s open links', () => {
  test('both ends open, either on the board, keyed in order; a finished end drops out', async () => {
    const { owner, workspace, project, ws, file } = await board();
    const api = await file('Ship the API');
    const ui = await file('Ship the screen');
    const docs = await file('Write the docs');
    const old = await file('Old task');
    const other = await createProject(owner, workspace.id, 'Mobile');
    const app = (
      await request(`${ws}/projects/${other.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title: 'Ship the app' },
      })
    ).json().issue as { id: string };
    await link(owner, ws, ui.id, api.id);
    await link(owner, ws, docs.id, api.id);
    await link(owner, ws, app.id, api.id);
    await link(owner, ws, old.id, ui.id);
    await request(`${ws}/issues/${old.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status: 'CANCELED' },
    });

    type Links = { links: { blockedId: string; blockedKey: string; blockerKey: string }[] };
    const { links } = (
      await request(`${ws}/projects/${project.id}/blocked`, { actor: owner })
    ).json<Links>();
    // What the API holds up, by key (the other board's app first); not the cancelled one.
    expect(links.map((l) => l.blockedId)).toEqual([app.id, ui.id, docs.id]);
    expect(new Set(links.map((l) => l.blockerKey)).size).toBe(1);
    expect(links[0]?.blockedKey).toMatch(/^[A-Z]+-\d+$/);

    // On the other board, the app waits on the API from this one.
    const theirs = (await request(`${ws}/projects/${other.id}/blocked`, { actor: owner })).json<
      Links & { issueIds: string[] }
    >();
    expect(theirs.issueIds).toEqual([app.id]);
    expect(theirs.links.map((l) => l.blockedId)).toEqual([app.id]);
  });
});

describe('where a chain of waiting ends', () => {
  type Roots = { atRoot: { title: string }[] };
  const rootsOf = async (actor: Actor, ws: string, issueId: string) =>
    (await request(`${ws}/issues/${issueId}/blocks`, { actor }))
      .json<Roots>()
      .atRoot.map((r) => r.title);
  const finish = (actor: Actor, ws: string, issueId: string, status: string) =>
    request(`${ws}/issues/${issueId}`, { method: 'PATCH', actor, payload: { status } });

  test('names the open issue at the end, past a blocker that waits too', async () => {
    const { owner, ws, file } = await board();
    const screen = await file('Ship the screen');
    const api = await file('Ship the API');
    const schema = await file('Settle the schema');
    const review = await file('Review the plan');
    await link(owner, ws, screen.id, api.id);
    await link(owner, ws, api.id, schema.id);
    await link(owner, ws, schema.id, review.id);
    // A finished link further on does not count: the chain ends at review.
    expect(await rootsOf(owner, ws, screen.id)).toEqual(['Review the plan']);
    await finish(owner, ws, review.id, 'DONE');
    expect(await rootsOf(owner, ws, screen.id)).toEqual(['Settle the schema']);
    // A blocker that waits on nothing open is its own root: nothing more to say.
    expect(await rootsOf(owner, ws, api.id)).toEqual([]);
  });

  test('a chain broken by a finished blocker ends there, and a direct blocker is not named twice', async () => {
    const { owner, ws, file } = await board();
    const screen = await file('Ship the screen');
    const api = await file('Ship the API');
    const schema = await file('Settle the schema');
    await link(owner, ws, screen.id, api.id);
    await link(owner, ws, api.id, schema.id);
    await link(owner, ws, screen.id, schema.id);
    expect(await rootsOf(owner, ws, screen.id)).toEqual([]);
    const other = await file('Another screen');
    await link(owner, ws, other.id, api.id);
    expect(await rootsOf(owner, ws, other.id)).toEqual(['Settle the schema']);
    await finish(owner, ws, api.id, 'CANCELED');
    expect(await rootsOf(owner, ws, other.id)).toEqual([]);
  });
});

describe('due days on linked issues', () => {
  test('each side says when it is due, so a blocker due later can be pointed out', async () => {
    const { owner, ws, file } = await board();
    const screen = await file('Ship the screen');
    const api = await file('Ship the API');
    await request(`${ws}/issues/${api.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { dueOn: '2027-01-09' },
    });
    await link(owner, ws, screen.id, api.id);
    type Due = { blockedBy: { dueOn: string | null }[]; blocking: { dueOn: string | null }[] };
    const mine = (await request(`${ws}/issues/${screen.id}/blocks`, { actor: owner })).json<Due>();
    expect(mine.blockedBy.map((b) => b.dueOn)).toEqual(['2027-01-09']);
    const theirs = (await request(`${ws}/issues/${api.id}/blocks`, { actor: owner })).json<Due>();
    expect(theirs.blocking.map((b) => b.dueOn)).toEqual([null]);
  });

  test('the issue at the root of a chain says when it is due too', async () => {
    const { owner, ws, file } = await board();
    const screen = await file('Ship the screen');
    const api = await file('Ship the API');
    const schema = await file('Settle the schema');
    await request(`${ws}/issues/${schema.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { dueOn: '2027-02-01' },
    });
    await link(owner, ws, screen.id, api.id);
    await link(owner, ws, api.id, schema.id);
    const roots = (await request(`${ws}/issues/${screen.id}/blocks`, { actor: owner })).json<{
      atRoot: { dueOn: string | null }[];
    }>().atRoot;
    expect(roots.map((r) => r.dueOn)).toEqual(['2027-02-01']);
  });
});
