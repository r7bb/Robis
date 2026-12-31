import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { memberInterestConfirmations, workspaceMembers, workspaces } from '@robis/database';
import { INTEREST_CONFIRM_EVERY_DAYS } from '@robis/shared';
import { and, eq, sql } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * The yearly reminder to confirm a register of interests: Your day lists
 * each workspace where you are a member and due (never confirmed, a year
 * or more ago, or an entry changed since), and the register tells an owner
 * or admin how many are due and marks each, while anyone else sees only
 * their own mark.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Due = {
  workspaceId: string;
  workspaceName: string;
  reason: string;
  confirmedAt: string | null;
};

/** A board: an owner, an admin, two members, a guest and an agent, with organization mode on. */
async function board(name = 'Harbour Trust', people?: { ana: Actor; ben: Actor }) {
  const owner = await createActor('Owner');
  const admin = await createActor('Admin');
  const ana = people?.ana ?? (await createActor('Ana'));
  const ben = people?.ben ?? (await createActor('Ben'));
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner, name);
  await turnOnOrganizationMode(owner, workspace.id);
  await addMember(owner, workspace.id, admin, 'ADMIN');
  await addMember(owner, workspace.id, ana, 'MEMBER');
  await addMember(owner, workspace.id, ben, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  const agentMade = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Register bot', role: 'MEMBER' },
  });
  expect(agentMade.statusCode).toBe(201);
  const agent = { authorization: `Bearer ${agentMade.json().token.secret}` };
  return { ws, workspace, owner, admin, ana, ben, guest, agent };
}

async function dueFor(actor: Actor): Promise<Due[]> {
  const got = await request('/me/interest-confirmations', { actor });
  expect(got.statusCode).toBe(200);
  return got.json().workspaces as Due[];
}

async function confirm(ws: string, actor: Actor) {
  const done = await request(`${ws}/interests/confirm`, { method: 'POST', actor });
  expect(done.statusCode).toBe(200);
}

async function addEntry(ws: string, actor: Actor) {
  const made = await request(`${ws}/interests`, {
    method: 'POST',
    actor,
    payload: { kind: 'directorship', description: 'Director, a housing charity' },
  });
  expect(made.statusCode).toBe(201);
  return made.json().entry as { id: string };
}

async function register(ws: string, actor: Actor) {
  const read = await request(`${ws}/interests`, { actor });
  expect(read.statusCode).toBe(200);
  return read.json() as {
    people: { userId: string; name: string }[];
    due: string[];
    dueCount: number | null;
  };
}

/**
 * Move someone's confirmation back this many days and a minute more, so
 * a database clock a little ahead of the server's cannot leave "365 days"
 * a moment short of a year.
 */
async function confirmedDaysAgo(workspaceId: string, userId: string, days: number) {
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(memberInterestConfirmations)
    .set({ confirmedAt: sql`now() - make_interval(days => ${days}, mins => 1)` })
    .where(
      and(
        eq(memberInterestConfirmations.workspaceId, workspaceId),
        eq(memberInterestConfirmations.userId, userId),
      ),
    );
}

describe('Your day', () => {
  test('lists a member who never confirmed, with the workspace', async () => {
    const s = await board();
    expect(await dueFor(s.ana)).toEqual([
      {
        workspaceId: s.workspace.id,
        workspaceName: 'Harbour Trust',
        reason: 'never',
        confirmedAt: null,
      },
    ]);
  });

  test(`lists a confirmation ${INTEREST_CONFIRM_EVERY_DAYS} days old, not one a day younger`, async () => {
    const s = await board();
    await confirm(s.ws, s.ana);
    await confirmedDaysAgo(s.workspace.id, s.ana.id, INTEREST_CONFIRM_EVERY_DAYS - 1);
    expect(await dueFor(s.ana)).toEqual([]);
    await confirmedDaysAgo(s.workspace.id, s.ana.id, INTEREST_CONFIRM_EVERY_DAYS);
    const [due] = await dueFor(s.ana);
    expect(due?.reason).toBe('old');
    expect(Date.parse(due?.confirmedAt ?? '')).toBeLessThan(
      Date.now() - (INTEREST_CONFIRM_EVERY_DAYS - 1) * 86_400_000,
    );
  });

  test('lists an entry changed after confirming, and confirming clears it', async () => {
    const s = await board();
    const entry = await addEntry(s.ws, s.ana);
    await confirm(s.ws, s.ana);
    expect(await dueFor(s.ana)).toEqual([]);
    const changed = await request(`${s.ws}/interests/${entry.id}`, {
      method: 'PATCH',
      actor: s.ana,
      payload: { description: 'Chair, a housing charity' },
    });
    expect(changed.statusCode).toBe(200);
    expect((await dueFor(s.ana)).map((d) => d.reason)).toEqual(['changed']);
    await confirm(s.ws, s.ana);
    expect(await dueFor(s.ana)).toEqual([]);

    // An old confirmation is cleared the same way.
    await confirmedDaysAgo(s.workspace.id, s.ana.id, INTEREST_CONFIRM_EVERY_DAYS + 30);
    expect((await dueFor(s.ana)).map((d) => d.reason)).toEqual(['old']);
    await confirm(s.ws, s.ana);
    expect(await dueFor(s.ana)).toEqual([]);
  });

  test('never lists a guest, an agent, an observer or someone who left', async () => {
    const s = await board();
    expect(await dueFor(s.guest)).toEqual([]);
    const asAgent = await request('/me/interest-confirmations', { headers: s.agent });
    // A workspace token reads no list across workspaces; were it let in, it would find none.
    expect(asAgent.json().workspaces ?? []).toEqual([]);

    const removed = await request(`${s.ws}/members/${s.ana.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBe(204);
    expect(await dueFor(s.ana)).toEqual([]);

    const { ownerDb } = await getHarness();
    await ownerDb
      .update(workspaceMembers)
      .set({ role: 'GUEST', observerSince: new Date() })
      .where(
        and(
          eq(workspaceMembers.workspaceId, s.workspace.id),
          eq(workspaceMembers.userId, s.ben.id),
        ),
      );
    expect(await dueFor(s.ben)).toEqual([]);
  });

  test('lists nothing where organization mode is off, or two-factor is asked of someone without it', async () => {
    const s = await board();
    expect(await dueFor(s.owner)).toHaveLength(1);
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(workspaces)
      .set({ requireTwoFactor: true })
      .where(eq(workspaces.id, s.workspace.id));
    expect(await dueFor(s.ana)).toEqual([]);
    await ownerDb
      .update(workspaces)
      .set({ requireTwoFactor: false, organizationMode: false })
      .where(eq(workspaces.id, s.workspace.id));
    for (const actor of [s.owner, s.admin, s.ana, s.ben]) {
      expect(await dueFor(actor)).toEqual([]);
    }
  });

  test('lists each workspace where you are due, by name, and confirming one leaves the other', async () => {
    const first = await board('Harbour Trust');
    const second = await board('Allotment Society', { ana: first.ana, ben: first.ben });
    expect((await dueFor(first.ana)).map((d) => d.workspaceName)).toEqual([
      'Allotment Society',
      'Harbour Trust',
    ]);
    await confirm(second.ws, first.ana);
    expect((await dueFor(first.ana)).map((d) => [d.workspaceName, d.reason])).toEqual([
      ['Harbour Trust', 'never'],
    ]);
  });
});

describe('the register', () => {
  test('tells an owner or admin how many members today are due, and marks each listed', async () => {
    const s = await board();
    await addEntry(s.ws, s.ana);
    await confirm(s.ws, s.ben);
    // Due: the owner, the admin and Ana; never the guest or the agent, and Ben confirmed.
    for (const actor of [s.owner, s.admin]) {
      const seen = await register(s.ws, actor);
      expect(seen.dueCount).toBe(3);
      const listed = new Set(seen.people.map((p) => p.userId));
      expect(new Set(seen.due)).toEqual(
        new Set([s.owner.id, s.admin.id, s.ana.id].filter((id) => listed.has(id))),
      );
      expect(seen.due).toContain(s.ana.id);
      expect(seen.due).not.toContain(s.ben.id);
    }
    await confirmedDaysAgo(s.workspace.id, s.ben.id, INTEREST_CONFIRM_EVERY_DAYS);
    await confirm(s.ws, s.ana);
    const after = await register(s.ws, s.owner);
    expect(after.dueCount).toBe(3);
    expect(after.due).toContain(s.ben.id);
    expect(after.due).not.toContain(s.ana.id);
  });

  test('a member sees only their own mark, no count, and the same people as before', async () => {
    const s = await board();
    await addEntry(s.ws, s.ben);
    await addEntry(s.ws, s.admin);
    await confirm(s.ws, s.ana);
    const ana = await register(s.ws, s.ana);
    expect(ana.dueCount).toBeNull();
    expect(ana.due).toEqual([]);
    expect(ana.people.map((p) => p.name)).toEqual(['Admin', 'Ana', 'Ben']);

    const ben = await register(s.ws, s.ben);
    expect(ben.dueCount).toBeNull();
    expect(ben.due).toEqual([s.ben.id]);
    expect(ben.people.map((p) => p.name)).toEqual(['Admin', 'Ana', 'Ben']);
    // Your day tells only the person themselves.
    expect((await dueFor(s.ben)).map((d) => d.workspaceId)).toEqual([s.workspace.id]);
    expect(await dueFor(s.ana)).toEqual([]);
  });
});
