import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { issueStars } from '@robis/database';
import { STARS_MAX } from '@robis/shared';
import { eq } from 'drizzle-orm';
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

async function setup() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  const base = `/workspaces/${workspace.id}`;
  const project = await createProject(owner, workspace.id);
  const file = async (title: string) =>
    (
      await request(`${base}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title },
      })
    ).json().issue as { id: string; key: string };
  return { owner, member, workspace, base, project, file };
}

const star = (actor: Actor, base: string, issueId: string, on = true) =>
  request(`${base}/issues/${issueId}/star`, { method: on ? 'PUT' : 'DELETE', actor });

const starsOf = async (actor: Actor, base: string) =>
  (await request(`${base}/stars`, { actor })).json().stars as {
    issueId: string;
    key: string;
    title: string;
    status: string;
  }[];

describe('starring issues', () => {
  test('starred issues are listed newest first, with key, title and status; each person’s own', async () => {
    const { owner, member, base, file } = await setup();
    const lift = await file('The lift is stuck');
    const door = await file('The door squeaks');

    expect((await star(member, base, lift.id)).statusCode).toBe(204);
    await Bun.sleep(5);
    await star(member, base, door.id);
    expect(await starsOf(member, base)).toEqual([
      { issueId: door.id, key: door.key, title: 'The door squeaks', status: 'TODO' },
      { issueId: lift.id, key: lift.key, title: 'The lift is stuck', status: 'TODO' },
    ]);
    expect(await starsOf(owner, base)).toEqual([]);
  });

  test('starring twice is once; unstarring takes it off, and unstarring again is harmless', async () => {
    const { member, base, file } = await setup();
    const lift = await file('The lift is stuck');
    await star(member, base, lift.id);
    await star(member, base, lift.id);
    expect(await starsOf(member, base)).toHaveLength(1);
    expect((await star(member, base, lift.id, false)).statusCode).toBe(204);
    expect((await star(member, base, lift.id, false)).statusCode).toBe(204);
    expect(await starsOf(member, base)).toEqual([]);
  });

  test('a deleted issue leaves the list', async () => {
    const { owner, member, base, file } = await setup();
    const lift = await file('The lift is stuck');
    await star(member, base, lift.id);
    await request(`${base}/issues/${lift.id}`, { method: 'DELETE', actor: owner });
    expect(await starsOf(member, base)).toEqual([]);
  });

  test(`at most ${STARS_MAX} in a workspace`, async () => {
    const { member, base, file } = await setup();
    const { db } = await getHarness();
    const issues = [];
    for (let n = 0; n <= STARS_MAX; n++) issues.push(await file(`Issue ${n}`));
    for (const issue of issues.slice(0, STARS_MAX)) await star(member, base, issue.id);
    const over = await star(member, base, issues[STARS_MAX]!.id);
    expect(over.statusCode).toBe(409);
    const kept = await db.select().from(issueStars).where(eq(issueStars.userId, member.id));
    expect(kept).toHaveLength(STARS_MAX);
  }, 60_000);
});

describe('what is refused', () => {
  test('a stranger, an issue from another workspace, and a bad id, all as not found', async () => {
    const { base, file } = await setup();
    const lift = await file('The lift is stuck');
    const stranger = await createActor('Stranger');
    expect((await star(stranger, base, lift.id)).statusCode).toBe(404);
    const elsewhere = await createWorkspace(stranger, 'Elsewhere');
    expect((await star(stranger, `/workspaces/${elsewhere.id}`, lift.id)).statusCode).toBe(404);
    expect((await star(stranger, `/workspaces/${elsewhere.id}`, 'nope')).statusCode).toBe(404);
  });

  test('a deleted account takes its stars with it', async () => {
    const { member, base, file } = await setup();
    const lift = await file('The lift is stuck');
    await star(member, base, lift.id);
    await request('/auth/me', {
      method: 'DELETE',
      actor: member,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    const { db } = await getHarness();
    expect(await db.select().from(issueStars).where(eq(issueStars.userId, member.id))).toEqual([]);
  });
});
