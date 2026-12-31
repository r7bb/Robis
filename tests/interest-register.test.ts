import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  auditEvents,
  memberInterestConfirmations,
  memberInterests,
  workspaceMembers,
} from '@robis/database';
import { INTEREST_DESCRIPTION_MAX, INTEREST_ENTRIES_MAX } from '@robis/shared';
import { and, asc, eq, like } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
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
 * The register of interests (organization mode): each member keeps their
 * own standing list of interests and says when it was complete. Members
 * and up read everyone's; only the person themselves changes their
 * entries, an admin included. Guests, agents, observers and people who
 * left are neither readers nor on it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Entry = { id: string; kind: string; description: string; since: string | null };
type Person = { userId: string; name: string; entries: Entry[]; confirmedAt: string | null };

/** A board: an owner, an admin, two members, a guest and an agent, with organization mode on. */
async function board({ organization = true } = {}) {
  const owner = await createActor('Owner');
  const admin = await createActor('Admin');
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  if (organization) await turnOnOrganizationMode(owner, workspace.id);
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

const add = (ws: string, actor: Actor, payload: unknown) =>
  request(`${ws}/interests`, { method: 'POST', actor, payload });

async function added(ws: string, actor: Actor, payload: unknown): Promise<Entry> {
  const made = await add(ws, actor, payload);
  expect(made.statusCode).toBe(201);
  return made.json().entry as Entry;
}

async function register(ws: string, actor: Actor) {
  const read = await request(`${ws}/interests`, { actor });
  expect(read.statusCode).toBe(200);
  return read.json() as { people: Person[]; mine: string; canManage: boolean };
}

const directorship = { kind: 'directorship', description: 'Director, a housing charity' };

describe('your own entries', () => {
  test('are added, changed and removed by you, and read by every member', async () => {
    const s = await board();
    const entry = await added(s.ws, s.ana, { ...directorship, since: '2021-04-01' });
    expect(entry).toMatchObject({ ...directorship, since: '2021-04-01' });

    const changed = await request(`${s.ws}/interests/${entry.id}`, {
      method: 'PATCH',
      actor: s.ana,
      payload: { description: 'Chair, a housing charity', since: null },
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().entry).toMatchObject({
      kind: 'directorship',
      description: 'Chair, a housing charity',
      since: null,
    });

    const seen = await register(s.ws, s.ben);
    const ana = seen.people.find((p) => p.userId === s.ana.id);
    expect(ana?.entries.map((e) => e.description)).toEqual(['Chair, a housing charity']);
    expect(seen.mine).toBe(s.ben.id);
    expect(seen.canManage).toBe(false);
    expect((await register(s.ws, s.admin)).canManage).toBe(true);

    const removed = await request(`${s.ws}/interests/${entry.id}`, {
      method: 'DELETE',
      actor: s.ana,
    });
    expect(removed.statusCode).toBe(204);
    const after = await register(s.ws, s.ana);
    expect(after.people.find((p) => p.userId === s.ana.id)?.entries).toEqual([]);
  });

  test('cannot be changed or removed by another member, nor by an admin or the owner', async () => {
    const s = await board();
    const entry = await added(s.ws, s.ana, directorship);
    for (const actor of [s.ben, s.admin, s.owner]) {
      const changed = await request(`${s.ws}/interests/${entry.id}`, {
        method: 'PATCH',
        actor,
        payload: { description: 'Not hers to write' },
      });
      expect(changed.statusCode).toBe(403);
      const removed = await request(`${s.ws}/interests/${entry.id}`, {
        method: 'DELETE',
        actor,
      });
      expect(removed.statusCode).toBe(403);
    }
    const ana = (await register(s.ws, s.ana)).people.find((p) => p.userId === s.ana.id);
    expect(ana?.entries.map((e) => e.description)).toEqual([directorship.description]);
  });

  test('an entry of another workspace is not found', async () => {
    const s = await board();
    const other = await board();
    const entry = await added(other.ws, other.ana, directorship);
    const changed = await request(`${s.ws}/interests/${entry.id}`, {
      method: 'PATCH',
      actor: s.owner,
      payload: { kind: 'other' },
    });
    expect(changed.statusCode).toBe(404);
    const malformed = await request(`${s.ws}/interests/not-an-id`, {
      method: 'DELETE',
      actor: s.ana,
    });
    expect(malformed.statusCode).toBe(404);
  });

  test(`hold at most ${INTEREST_ENTRIES_MAX} each`, async () => {
    const s = await board();
    const { ownerDb } = await getHarness();
    await ownerDb.insert(memberInterests).values(
      Array.from({ length: INTEREST_ENTRIES_MAX }, (_, i) => ({
        workspaceId: s.workspace.id,
        userId: s.ana.id,
        kind: 'gift' as const,
        description: `Gift ${i + 1}`,
      })),
    );
    const full = await add(s.ws, s.ana, directorship);
    expect(full.statusCode).toBe(409);
    expect(full.json().error).toBe('register_full');
    expect((await add(s.ws, s.ben, directorship)).statusCode).toBe(201);
  });

  test('need a kind it knows and a description of 1 to 500 characters', async () => {
    const s = await board();
    for (const payload of [
      { kind: 'directorship', description: '' },
      { kind: 'directorship', description: '   ' },
      { kind: 'directorship', description: 'x'.repeat(INTEREST_DESCRIPTION_MAX + 1) },
      { kind: 'hobby', description: 'Sailing' },
      { kind: 'gift', description: 'Tickets', since: '1850-01-01' },
      { kind: 'gift', description: 'Tickets', since: '2026-02-30' },
    ]) {
      expect((await add(s.ws, s.ana, payload)).statusCode).toBe(400);
    }
    const longest = await add(s.ws, s.ana, {
      kind: 'other',
      description: 'x'.repeat(INTEREST_DESCRIPTION_MAX),
    });
    expect(longest.statusCode).toBe(201);
    const blank = await request(`${s.ws}/interests/${longest.json().entry.id}`, {
      method: 'PATCH',
      actor: s.ana,
      payload: {},
    });
    expect(blank.statusCode).toBe(400);
  });
});

describe('confirming', () => {
  test('sets when you confirmed, kept as entries change after it', async () => {
    const s = await board();
    expect((await register(s.ws, s.ana)).people).toEqual([
      { userId: s.ana.id, name: 'Ana', entries: [], confirmedAt: null },
    ]);
    const confirmed = await request(`${s.ws}/interests/confirm`, {
      method: 'POST',
      actor: s.ana,
    });
    expect(confirmed.statusCode).toBe(200);
    const at = confirmed.json().confirmedAt as string;
    expect(Date.parse(at)).not.toBeNaN();

    const entry = await added(s.ws, s.ana, directorship);
    const ana = (await register(s.ws, s.ben)).people.find((p) => p.userId === s.ana.id);
    expect(ana?.confirmedAt).toBe(at);
    expect(ana?.entries.map((e) => e.id)).toEqual([entry.id]);
  });

  test('lists people by name: those with entries or a confirmation, and you', async () => {
    const s = await board();
    await added(s.ws, s.ben, directorship);
    await request(`${s.ws}/interests/confirm`, { method: 'POST', actor: s.admin });
    const names = (await register(s.ws, s.owner)).people.map((p) => p.name);
    expect(names).toEqual(['Admin', 'Ben', 'Owner']);
  });
});

describe('who reads and writes', () => {
  test('a guest, an agent and a stranger are refused', async () => {
    const s = await board();
    const stranger = await createActor('Stranger');
    expect((await request(`${s.ws}/interests`, { actor: s.guest })).statusCode).toBe(403);
    expect((await add(s.ws, s.guest, directorship)).statusCode).toBe(403);
    expect((await request(`${s.ws}/interests`, { actor: stranger })).statusCode).toBe(404);
    expect((await request(`${s.ws}/interests`, { headers: s.agent })).statusCode).toBe(403);
    const byAgent = await request(`${s.ws}/interests`, {
      method: 'POST',
      headers: s.agent,
      payload: directorship,
    });
    expect(byAgent.statusCode).toBe(403);
    const confirmByAgent = await request(`${s.ws}/interests/confirm`, {
      method: 'POST',
      headers: s.agent,
    });
    expect(confirmByAgent.statusCode).toBe(403);
  });

  test('with organization mode off, the register is not there', async () => {
    const s = await board({ organization: false });
    expect((await request(`${s.ws}/interests`, { actor: s.owner })).statusCode).toBe(404);
    expect((await add(s.ws, s.ana, directorship)).statusCode).toBe(404);
  });

  test('someone who left, and an observer, are not on it', async () => {
    const s = await board();
    await added(s.ws, s.ana, directorship);
    await added(s.ws, s.ben, { kind: 'gift', description: 'Dinner from a supplier' });
    const removed = await request(`${s.ws}/members/${s.ana.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBe(204);
    // An observer's seat is a guest's, marked as once by a course.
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
    const people = (await register(s.ws, s.owner)).people.map((p) => p.userId);
    expect(people).toEqual([s.owner.id]);
  });
});

describe('the trail', () => {
  test('says what changed and the kind, never the description', async () => {
    const s = await board();
    const entry = await added(s.ws, s.ana, directorship);
    await request(`${s.ws}/interests/${entry.id}`, {
      method: 'PATCH',
      actor: s.ana,
      payload: { kind: 'employment', description: 'Clerk, a housing charity' },
    });
    await request(`${s.ws}/interests/${entry.id}`, { method: 'DELETE', actor: s.ana });
    await request(`${s.ws}/interests/confirm`, { method: 'POST', actor: s.ana });
    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.workspaceId, s.workspace.id), like(auditEvents.eventType, 'interest.%')),
      )
      .orderBy(asc(auditEvents.seq));
    expect(trail.map((row) => [row.eventType, JSON.parse(row.payload)])).toEqual([
      ['interest.added', { kind: 'directorship' }],
      ['interest.changed', { kind: 'employment' }],
      ['interest.removed', { kind: 'employment' }],
      ['interest.confirmed', { entries: 0 }],
    ]);
    expect(JSON.stringify(trail)).not.toContain('housing');
  });
});

describe('deleting an account', () => {
  test('removes the person’s entries and confirmations', async () => {
    const s = await board();
    await added(s.ws, s.ana, directorship);
    await request(`${s.ws}/interests/confirm`, { method: 'POST', actor: s.ana });
    await added(s.ws, s.ben, { kind: 'gift', description: 'Theatre tickets' });
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: s.ana,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    const left = await ownerDb
      .select({ userId: memberInterests.userId })
      .from(memberInterests)
      .where(eq(memberInterests.workspaceId, s.workspace.id));
    expect(left).toEqual([{ userId: s.ben.id }]);
    const confirmations = await ownerDb
      .select()
      .from(memberInterestConfirmations)
      .where(eq(memberInterestConfirmations.userId, s.ana.id));
    expect(confirmations).toEqual([]);
  });
});
