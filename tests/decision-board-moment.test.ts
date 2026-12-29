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
 * The board when this was decided (R6): a decided decision on a board, or
 * drawn from an issue on one, names that board and the moment it was
 * decided (its `decision.decided` event), so its page links to the board
 * rewound to then. A proposed decision, or one with no board, names none;
 * and a board the reader may not read is never named. Rewinding the board
 * to that moment shows it as it stood when the decision was made, not as
 * it was moved after.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type BoardMoment = { projectId: string; at: string } | null;
type Detail = {
  decision: { id: string; decidedAt: string | null };
  boardWhenDecided: BoardMoment;
  history: { eventType: string; at: string }[];
  sources: { kind: string; state: string }[];
};

const pause = () => new Promise((resolve) => setTimeout(resolve, 15));

async function team() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const member = await createActor('Member');
  const guest = await createActor('Guest');
  await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  return { owner, member, guest, workspace, ws: `/workspaces/${workspace.id}` };
}

async function propose(actor: Actor, ws: string, extra: object = {}) {
  const made = await request(`${ws}/decisions`, {
    method: 'POST',
    actor,
    payload: { title: 'Ship on Fridays', statement: 'We ship on Fridays', ...extra },
  });
  expect(made.statusCode).toBe(201);
  return made.json() as Detail;
}

async function decide(actor: Actor, ws: string, id: string) {
  const done = await request(`${ws}/decisions/${id}/decide`, { method: 'POST', actor });
  expect(done.statusCode).toBe(200);
  return done.json() as Detail;
}

async function read(actor: Actor, ws: string, id: string) {
  const got = await request(`${ws}/decisions/${id}`, { actor });
  expect(got.statusCode).toBe(200);
  return got.json() as Detail;
}

async function fileIssue(actor: Actor, ws: string, projectId: string, title: string) {
  const made = await request(`${ws}/projects/${projectId}/issues`, {
    method: 'POST',
    actor,
    payload: { title },
  });
  expect(made.statusCode).toBe(201);
  return made.json().issue as { id: string };
}

describe('the board when it was decided', () => {
  test('a decided decision on a board names the board and the moment of its decided event', async () => {
    const { owner, workspace, ws } = await team();
    const board = await createProject(owner, workspace.id);
    const made = await propose(owner, ws, { projectId: board.id });
    expect(made.boardWhenDecided).toBeNull();

    const decided = await decide(owner, ws, made.decision.id);
    const event = decided.history.find((entry) => entry.eventType === 'decision.decided');
    expect(decided.boardWhenDecided).toEqual({ projectId: board.id, at: event!.at });
    // Its decided event comes as it is decided: the moment is no earlier than that.
    expect(Date.parse(event!.at)).toBeGreaterThanOrEqual(Date.parse(decided.decision.decidedAt!));
  });

  test('with no board of its own, the board of the issue it came from', async () => {
    const { owner, guest, workspace, ws } = await team();
    const board = await createProject(owner, workspace.id);
    const issue = await fileIssue(owner, ws, board.id, 'Release train');
    const made = await propose(owner, ws, { sources: [{ kind: 'issue', refId: issue.id }] });
    await decide(owner, ws, made.decision.id);
    expect((await read(guest, ws, made.decision.id)).boardWhenDecided?.projectId).toBe(board.id);
  });

  test('no board and no issue, no link', async () => {
    const { owner, ws } = await team();
    const made = await propose(owner, ws);
    expect((await decide(owner, ws, made.decision.id)).boardWhenDecided).toBeNull();
  });

  test('a private board is named only to its people', async () => {
    const { owner, member, ws } = await team();
    const made = await request(`${ws}/projects`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Hush', key: 'HUSH', private: true },
    });
    expect(made.statusCode).toBe(201);
    const hush = made.json().project as { id: string };
    const issue = await fileIssue(owner, ws, hush.id, 'Quiet plan');
    // Drawn from the private board's issue, kept on no board: everyone reads the decision.
    const decision = await propose(owner, ws, { sources: [{ kind: 'issue', refId: issue.id }] });
    await decide(owner, ws, decision.decision.id);

    expect((await read(owner, ws, decision.decision.id)).boardWhenDecided?.projectId).toBe(hush.id);
    const outside = await read(member, ws, decision.decision.id);
    expect(outside.sources.map((s) => s.state)).toEqual(['hidden']);
    expect(outside.boardWhenDecided).toBeNull();
    expect(JSON.stringify(outside)).not.toContain(hush.id);
  });
});

describe('the link opens the right moment', () => {
  test('the board rewound to the moment shows a card where it was then, not where it went after', async () => {
    const { owner, member, workspace, ws } = await team();
    const board = await createProject(owner, workspace.id);
    const card = await fileIssue(owner, ws, board.id, 'Login');
    const moved = await request(`${ws}/issues/${card.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status: 'IN_PROGRESS' },
    });
    expect(moved.statusCode).toBe(200);
    const made = await propose(owner, ws, { projectId: board.id });
    await decide(owner, ws, made.decision.id);
    await pause();
    const after = await request(`${ws}/issues/${card.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status: 'DONE' },
    });
    expect(after.statusCode).toBe(200);

    const { boardWhenDecided } = await read(member, ws, made.decision.id);
    const rewound = await request(
      `${ws}/projects/${board.id}/rewind?at=${encodeURIComponent(boardWhenDecided!.at)}`,
      { actor: member },
    );
    expect(rewound.statusCode).toBe(200);
    const issues = rewound.json().issues as { id: string; status?: string }[];
    expect(issues.find((issue) => issue.id === card.id)?.status).toBe('IN_PROGRESS');
  });
});
