import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { issueWatchers, notifications } from '@robis/database';
import { handlers } from '@robis/worker/handlers';
import { and, eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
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

beforeEach(resetDatabase);
afterAll(closeHarness);

/** An issue the owner filed, with a member and a guest in the workspace. */
async function setup() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const base = `/workspaces/${workspace.id}`;
  const project = await createProject(owner, workspace.id);
  const issue = (
    await request(`${base}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'The lift is stuck' },
    })
  ).json().issue as { id: string };
  return { owner, member, guest, workspace, base, issue };
}

const watch = (actor: Actor, base: string, issueId: string, on = true) =>
  request(`${base}/issues/${issueId}/watch`, { method: on ? 'PUT' : 'DELETE', actor });

/** The answer's body, as the contract shapes it. */
const watchState = async (response: ReturnType<typeof watch>) =>
  (await response).json() as { watching: boolean };

/** Comment, then run the notification job for it, as the worker would. */
async function comment(actor: Actor, base: string, issueId: string, body: string) {
  const { db } = await getHarness();
  const created = (
    await request(`${base}/issues/${issueId}/comments`, {
      method: 'POST',
      actor,
      payload: { body },
    })
  ).json().comment as { id: string };
  await handlers['notify.mentions']!({ commentId: created.id }, { db });
  return created;
}

async function toldOf(actor: Actor) {
  const { db } = await getHarness();
  return db
    .select()
    .from(notifications)
    .where(and(eq(notifications.userId, actor.id), eq(notifications.kind, 'issue_comment')));
}

describe('watching an issue', () => {
  test('a watcher is told of each new comment, as the filer is', async () => {
    const { member, guest, base, issue } = await setup();
    expect(await watchState(watch(member, base, issue.id))).toEqual({ watching: true });
    expect(
      await watchState(request(`${base}/issues/${issue.id}/watch`, { actor: member })),
    ).toEqual({ watching: true });

    await comment(guest, base, issue.id, 'Still stuck on floor 3');
    const second = await comment(guest, base, issue.id, 'And floor 4');
    expect(await toldOf(member)).toHaveLength(2);

    // Deleted, its words leave the inbox with it.
    const gone = await request(`${base}/comments/${second.id}`, { method: 'DELETE', actor: guest });
    expect(gone.statusCode).toBe(204);
    expect(await toldOf(member)).toHaveLength(1);
  });

  test('nobody hears of their own comment, and unwatching stops it', async () => {
    const { owner, member, base, issue } = await setup();
    await watch(member, base, issue.id);
    await comment(member, base, issue.id, 'I will look');
    expect(await toldOf(member)).toHaveLength(0);

    expect(await watchState(watch(member, base, issue.id, false))).toEqual({ watching: false });
    await comment(owner, base, issue.id, 'Thanks');
    expect(await toldOf(member)).toHaveLength(0);
  });

  test('watching twice is once, and a guest may watch', async () => {
    const { guest, base, issue } = await setup();
    await watch(guest, base, issue.id);
    expect((await watch(guest, base, issue.id)).statusCode).toBe(200);
    const { db } = await getHarness();
    expect(
      await db.select().from(issueWatchers).where(eq(issueWatchers.userId, guest.id)),
    ).toHaveLength(1);
  });

  test('someone who left the workspace is no longer told', async () => {
    const { owner, member, base, issue } = await setup();
    await watch(member, base, issue.id);
    await request(`${base}/members/me`, { method: 'DELETE', actor: member });
    await comment(owner, base, issue.id, 'After they left');
    expect(await toldOf(member)).toHaveLength(0);
  });
});

describe('commenting starts watching', () => {
  test('whoever comments hears of the replies, and can still stop', async () => {
    const { owner, guest, base, issue } = await setup();
    await comment(guest, base, issue.id, 'Still stuck on floor 3');
    expect(await watchState(request(`${base}/issues/${issue.id}/watch`, { actor: guest }))).toEqual(
      { watching: true },
    );

    await comment(owner, base, issue.id, 'Engineer on the way');
    expect(await toldOf(guest)).toHaveLength(1);

    await watch(guest, base, issue.id, false);
    await comment(owner, base, issue.id, 'Fixed');
    expect(await toldOf(guest)).toHaveLength(1);
  });
});

describe('what is refused', () => {
  test('a stranger, another workspace and a bad id are all not found', async () => {
    const { base, issue } = await setup();
    const stranger = await createActor('Stranger');
    expect((await watch(stranger, base, issue.id)).statusCode).toBe(404);
    const elsewhere = await createWorkspace(stranger, 'Elsewhere');
    expect((await watch(stranger, `/workspaces/${elsewhere.id}`, issue.id)).statusCode).toBe(404);
    expect((await watch(stranger, `/workspaces/${elsewhere.id}`, 'nope')).statusCode).toBe(404);
  });

  test('a deleted account stops watching', async () => {
    const { member, base, issue } = await setup();
    await watch(member, base, issue.id);
    await request('/auth/me', {
      method: 'DELETE',
      actor: member,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    const { db } = await getHarness();
    expect(
      await db.select().from(issueWatchers).where(eq(issueWatchers.userId, member.id)),
    ).toEqual([]);
  });
});
