import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { pushSubscriptions, users, workspaceMembers } from '@robis/database';
import { and, eq, sql } from 'drizzle-orm';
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

/**
 * Your first week: shown only to someone who joined, each step ticked from
 * what they really did in this workspace (never from another workspace),
 * a guest's shorter list, marks kept on the seat, and the list put away
 * for good once dismissed.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Step = { id: string; done: boolean };
type State = { shown: boolean; steps: Step[] };

const DAY_MS = 86_400_000;

const path = (workspaceId: string) => `/workspaces/${workspaceId}/first-week`;
const read = async (actor: Actor | undefined, workspaceId: string) => {
  const response = await request(path(workspaceId), { actor });
  return { status: response.statusCode, state: response.json() as State };
};
const mark = (actor: Actor, workspaceId: string, value: unknown) =>
  request(`${path(workspaceId)}/marks`, { method: 'POST', actor, payload: { mark: value } });
const doneOf = async (actor: Actor, workspaceId: string) =>
  Object.fromEntries((await read(actor, workspaceId)).state.steps.map((s) => [s.id, s.done]));

/** An owner's workspace with a board and a room, and a member who joined it. */
async function joined(role: 'MEMBER' | 'GUEST' = 'MEMBER') {
  const owner = await createActor('Owner');
  const member = await createActor('Joiner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const channel = (
    await request(`/workspaces/${workspace.id}/channels`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'team' },
    })
  ).json().channel as { id: string };
  await addMember(owner, workspace.id, member, role);
  return { owner, member, workspace, project, channel };
}

async function fileIssue(actor: Actor, workspaceId: string, projectId: string) {
  const response = await request(`/workspaces/${workspaceId}/projects/${projectId}/issues`, {
    method: 'POST',
    actor,
    payload: { title: 'Something to do' },
  });
  expect(response.statusCode).toBe(201);
  return response.json().issue as { id: string };
}

const assign = (actor: Actor, workspaceId: string, issueId: string, assigneeId: string) =>
  request(`/workspaces/${workspaceId}/issues/${issueId}`, {
    method: 'PATCH',
    actor,
    payload: { assigneeId },
  });

const say = (actor: Actor, workspaceId: string, channelId: string) =>
  request(`/workspaces/${workspaceId}/channels/${channelId}/messages`, {
    method: 'POST',
    actor,
    payload: { body: 'Hello all' },
  });

describe('who sees it', () => {
  test('signed out is a 401', async () => {
    const { workspace } = await joined();
    expect((await read(undefined, workspace.id)).status).toBe(401);
  });

  test('someone outside the workspace gets a 404', async () => {
    const { workspace } = await joined();
    const stranger = await createActor('Stranger');
    expect((await read(stranger, workspace.id)).status).toBe(404);
  });

  test('the owner who made the workspace never sees it', async () => {
    const { owner, workspace } = await joined();
    expect(await read(owner, workspace.id)).toEqual({
      status: 200,
      state: { shown: false, steps: [] },
    });
  });

  test('a member who joined sees all six steps, none done yet', async () => {
    const { member, workspace } = await joined();
    const { status, state } = await read(member, workspace.id);
    expect(status).toBe(200);
    expect(state.shown).toBe(true);
    expect(state.steps).toEqual(
      ['profile', 'board', 'issue', 'chat', 'device', 'capture'].map((id) => ({ id, done: false })),
    );
  });

  test('a guest sees the four steps a guest can do', async () => {
    const { member, workspace } = await joined('GUEST');
    const { state } = await read(member, workspace.id);
    expect(state.steps.map((s) => s.id)).toEqual(['profile', 'board', 'chat', 'device']);
  });

  test('past the first days it stays away', async () => {
    const { member, workspace } = await joined();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(workspaceMembers)
      .set({ createdAt: new Date(Date.now() - 15 * DAY_MS) })
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, member.id)),
      );
    expect((await read(member, workspace.id)).state).toEqual({ shown: false, steps: [] });
  });
});

describe('each step ticks from what really happened', () => {
  test('a line about you, or a photo', async () => {
    const { member, workspace } = await joined();
    const bio = await request(`/workspaces/${workspace.id}/people/me`, {
      method: 'PATCH',
      actor: member,
      payload: { bio: 'Here to help with the web app' },
    });
    expect(bio.statusCode).toBe(200);
    expect((await doneOf(member, workspace.id)).profile).toBe(true);

    const other = await joined();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(users)
      .set({ avatarKind: 'photo', avatarRef: 'photo-key' })
      .where(eq(users.id, other.member.id));
    expect((await doneOf(other.member, other.workspace.id)).profile).toBe(true);
  });

  test('a board opened, as the board page tells it', async () => {
    const { member, workspace } = await joined();
    const marked = await mark(member, workspace.id, 'board');
    expect(marked.statusCode).toBe(200);
    expect((marked.json() as State).steps.find((s) => s.id === 'board')?.done).toBe(true);
    expect((await doneOf(member, workspace.id)).board).toBe(true);
  });

  test('taking an issue: assigning it to yourself', async () => {
    const { owner, member, workspace, project } = await joined();
    const issue = await fileIssue(owner, workspace.id, project.id);
    expect((await assign(member, workspace.id, issue.id, member.id)).statusCode).toBe(200);
    const done = await doneOf(member, workspace.id);
    expect(done.issue).toBe(true);
    // Taking one is not filing one.
    expect(done.capture).toBe(false);
  });

  test('an issue someone else put your name on does not count until you act on it', async () => {
    const { owner, member, workspace, project } = await joined();
    const issue = await fileIssue(owner, workspace.id, project.id);
    expect((await assign(owner, workspace.id, issue.id, member.id)).statusCode).toBe(200);
    expect((await doneOf(member, workspace.id)).issue).toBe(false);

    const moved = await request(`/workspaces/${workspace.id}/issues/${issue.id}`, {
      method: 'PATCH',
      actor: member,
      payload: { status: 'IN_PROGRESS' },
    });
    expect(moved.statusCode).toBe(200);
    expect((await doneOf(member, workspace.id)).issue).toBe(true);
  });

  test('saying hello in chat', async () => {
    const { member, workspace, channel } = await joined();
    expect((await say(member, workspace.id, channel.id)).statusCode).toBe(201);
    expect((await doneOf(member, workspace.id)).chat).toBe(true);
  });

  test('a device taking pushes, or the step skipped', async () => {
    const { member, workspace } = await joined();
    const { ownerDb } = await getHarness();
    await ownerDb
      .insert(pushSubscriptions)
      .values({ userId: member.id, endpoint: 'https://push.example.test/first-week' });
    expect((await doneOf(member, workspace.id)).device).toBe(true);

    const other = await joined();
    expect((await mark(other.member, other.workspace.id, 'device')).statusCode).toBe(200);
    expect((await doneOf(other.member, other.workspace.id)).device).toBe(true);
  });

  test('filing an issue, as quick capture does', async () => {
    const { member, workspace, project } = await joined();
    await fileIssue(member, workspace.id, project.id);
    expect((await doneOf(member, workspace.id)).capture).toBe(true);
  });
});

describe('workspace isolation', () => {
  test('what you do in another workspace never ticks a step here', async () => {
    const here = await joined();
    const { member } = here;
    const elsewhereOwner = await createActor('Elsewhere');
    const elsewhere = await createWorkspace(elsewhereOwner, 'Elsewhere');
    const board = await createProject(elsewhereOwner, elsewhere.id);
    const room = (
      await request(`/workspaces/${elsewhere.id}/channels`, {
        method: 'POST',
        actor: elsewhereOwner,
        payload: { name: 'hello' },
      })
    ).json().channel as { id: string };
    await addMember(elsewhereOwner, elsewhere.id, member, 'MEMBER');

    const issue = await fileIssue(member, elsewhere.id, board.id);
    await assign(member, elsewhere.id, issue.id, member.id);
    await say(member, elsewhere.id, room.id);
    await request(`/workspaces/${elsewhere.id}/people/me`, {
      method: 'PATCH',
      actor: member,
      payload: { bio: 'Somewhere else entirely' },
    });
    await mark(member, elsewhere.id, 'board');
    await mark(member, elsewhere.id, 'closed');

    const { state } = await read(member, here.workspace.id);
    expect(state.shown).toBe(true);
    expect(state.steps.every((s) => !s.done)).toBe(true);
  });
});

describe('putting it away', () => {
  test('dismissed, it stays away', async () => {
    const { member, workspace } = await joined();
    const closed = await mark(member, workspace.id, 'closed');
    expect(closed.json() as State).toEqual({ shown: false, steps: [] });
    expect((await read(member, workspace.id)).state).toEqual({ shown: false, steps: [] });
  });

  test('marks add to each other rather than replace', async () => {
    const { member, workspace } = await joined();
    await mark(member, workspace.id, 'board');
    await mark(member, workspace.id, 'device');
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select({ firstWeek: workspaceMembers.firstWeek })
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, member.id)),
      );
    expect(row?.firstWeek).toEqual({ board: true, device: true });
  });

  test('an unknown mark is refused', async () => {
    const { member, workspace } = await joined();
    expect((await mark(member, workspace.id, 'everything')).statusCode).toBe(400);
  });
});

describe('the edges', () => {
  test('an agent in the workspace never sees it, and its marks are not kept', async () => {
    const { owner, workspace } = await joined();
    const created = await request(`/workspaces/${workspace.id}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Triage bot', role: 'MEMBER' },
    });
    expect(created.statusCode).toBe(201);
    const { agent, token } = created.json() as { agent: { id: string }; token: { secret: string } };
    const headers = { authorization: `Bearer ${token.secret}` };
    const seen = await request(path(workspace.id), { headers });
    expect(seen.statusCode).toBe(200);
    expect(seen.json() as State).toEqual({ shown: false, steps: [] });
    const marked = await request(`${path(workspace.id)}/marks`, {
      method: 'POST',
      headers,
      payload: { mark: 'board' },
    });
    expect(marked.statusCode).toBe(200);
    expect(marked.json() as State).toEqual({ shown: false, steps: [] });
    const { ownerDb } = await getHarness();
    const [seat] = await ownerDb
      .select({ firstWeek: workspaceMembers.firstWeek })
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, agent.id)),
      );
    expect(seat?.firstWeek ?? null).toBeNull();
  });

  test('a mark already kept is not written again', async () => {
    const { member, workspace } = await joined();
    expect((await mark(member, workspace.id, 'board')).statusCode).toBe(200);
    const { ownerDb } = await getHarness();
    const version = async () =>
      (
        await ownerDb.execute(
          sql`select xmin::text as version from workspace_members where workspace_id = ${workspace.id} and user_id = ${member.id}`,
        )
      )[0];
    const before = await version();
    expect((await mark(member, workspace.id, 'board')).statusCode).toBe(200);
    expect(await version()).toEqual(before);
  });
});
