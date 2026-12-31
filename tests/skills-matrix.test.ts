import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, boardSkillRatings, boardSkills, workspaceMembers } from '@robis/database';
import { SKILL_NAME_MAX, SKILLS_MAX } from '@robis/shared';
import { and, asc, eq, like } from 'drizzle-orm';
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
import { addSeat } from './resolutions-setup.ts';

/**
 * The board skills matrix (organization mode): owners and admins keep the
 * list of skills; each member rates only themselves; every member reads
 * the whole matrix, with each skill's cover among voting seat holders, or
 * everyone when nobody holds a voting seat. Guests, agents and strangers
 * take no part; someone who left, or an observer, is not on it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Cover = { strong: number; some: number; none: number; unrated: number };
type Skill = { id: string; name: string; description: string | null; cover: Cover; thin: boolean };
type Person = {
  userId: string;
  name: string;
  votingSeat: boolean;
  ratings: { skillId: string; level: number }[];
};
type Matrix = {
  skills: Skill[];
  people: Person[];
  board: 'voting_seats' | 'everyone';
  mine: string;
  canManage: boolean;
};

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
    payload: { name: 'Skills bot', role: 'MEMBER' },
  });
  expect(agentMade.statusCode).toBe(201);
  const agent = { authorization: `Bearer ${agentMade.json().token.secret}` };
  return { ws, workspace, owner, admin, ana, ben, guest, agent };
}

const add = (ws: string, actor: Actor, payload: unknown) =>
  request(`${ws}/skills`, { method: 'POST', actor, payload });

async function added(ws: string, actor: Actor, name: string, description?: string) {
  const made = await add(ws, actor, { name, description });
  expect(made.statusCode).toBe(201);
  return made.json().skill as { id: string; name: string; description: string | null };
}

const rate = (ws: string, actor: Actor, skillId: string, level: number | null, extra = {}) =>
  request(`${ws}/skills/${skillId}/rating`, {
    method: 'PUT',
    actor,
    payload: { level, ...extra },
  });

async function rated(ws: string, actor: Actor, skillId: string, level: number | null) {
  const got = await rate(ws, actor, skillId, level);
  expect(got.statusCode).toBe(200);
  expect(got.json() as unknown).toEqual({ level });
}

async function matrix(ws: string, actor: Actor): Promise<Matrix> {
  const read = await request(`${ws}/skills`, { actor });
  expect(read.statusCode).toBe(200);
  return read.json() as Matrix;
}

const levelsOf = (m: Matrix, userId: string) =>
  m.people.find((person) => person.userId === userId)?.ratings ?? [];

describe('the list of skills', () => {
  test('is kept by owners and admins, in the order added, and read by every member', async () => {
    const s = await board();
    const finance = await added(s.ws, s.owner, 'Finance and audit', 'Reading accounts');
    const legal = await added(s.ws, s.admin, 'Legal and governance');
    expect(legal.description).toBeNull();

    const changed = await request(`${s.ws}/skills/${legal.id}`, {
      method: 'PATCH',
      actor: s.admin,
      payload: { name: 'Law and governance', description: 'Board duties' },
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().skill).toEqual({
      id: legal.id,
      name: 'Law and governance',
      description: 'Board duties',
    });

    const seen = await matrix(s.ws, s.ana);
    expect(seen.skills.map((skill) => [skill.name, skill.description])).toEqual([
      ['Finance and audit', 'Reading accounts'],
      ['Law and governance', 'Board duties'],
    ]);
    expect(seen.canManage).toBe(false);
    expect(seen.mine).toBe(s.ana.id);
    expect((await matrix(s.ws, s.admin)).canManage).toBe(true);

    const removed = await request(`${s.ws}/skills/${finance.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBe(204);
    expect((await matrix(s.ws, s.ana)).skills.map((skill) => skill.id)).toEqual([legal.id]);
  });

  test('cannot be changed by a member', async () => {
    const s = await board();
    const skill = await added(s.ws, s.owner, 'Risk');
    expect((await add(s.ws, s.ana, { name: 'Strategy' })).statusCode).toBe(403);
    const renamed = await request(`${s.ws}/skills/${skill.id}`, {
      method: 'PATCH',
      actor: s.ana,
      payload: { name: 'Not hers to name' },
    });
    expect(renamed.statusCode).toBe(403);
    const removed = await request(`${s.ws}/skills/${skill.id}`, { method: 'DELETE', actor: s.ben });
    expect(removed.statusCode).toBe(403);
    const batch = await request(`${s.ws}/skills/batch`, {
      method: 'POST',
      actor: s.ana,
      payload: { skills: [{ name: 'Strategy' }] },
    });
    expect(batch.statusCode).toBe(403);
    expect((await matrix(s.ws, s.ana)).skills.map((row) => row.name)).toEqual(['Risk']);
  });

  test('needs a name of 1 to 80 characters, one name once whatever its case', async () => {
    const s = await board();
    for (const payload of [
      { name: '' },
      { name: '   ' },
      { name: 'x'.repeat(SKILL_NAME_MAX + 1) },
      { name: 'Risk', description: 'x'.repeat(201) },
      {},
    ]) {
      expect((await add(s.ws, s.owner, payload)).statusCode).toBe(400);
    }
    const risk = await added(s.ws, s.owner, '  Risk  ', '   ');
    expect(risk).toMatchObject({ name: 'Risk', description: null });
    const again = await add(s.ws, s.admin, { name: 'RISK' });
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('skill_exists');
    const strategy = await added(s.ws, s.owner, 'Strategy');
    const clash = await request(`${s.ws}/skills/${strategy.id}`, {
      method: 'PATCH',
      actor: s.owner,
      payload: { name: 'risk' },
    });
    expect(clash.statusCode).toBe(409);
    const own = await request(`${s.ws}/skills/${risk.id}`, {
      method: 'PATCH',
      actor: s.owner,
      payload: { name: 'risk' },
    });
    expect(own.statusCode).toBe(200);
    const empty = await request(`${s.ws}/skills/${risk.id}`, {
      method: 'PATCH',
      actor: s.owner,
      payload: {},
    });
    expect(empty.statusCode).toBe(400);
  });

  test(`holds at most ${SKILLS_MAX} skills`, async () => {
    const s = await board();
    const { ownerDb } = await getHarness();
    await ownerDb.insert(boardSkills).values(
      Array.from({ length: SKILLS_MAX }, (_, i) => ({
        workspaceId: s.workspace.id,
        name: `Skill ${i + 1}`,
      })),
    );
    const full = await add(s.ws, s.owner, { name: 'One more' });
    expect(full.statusCode).toBe(409);
    expect(full.json().error).toBe('skills_full');
    const batch = await request(`${s.ws}/skills/batch`, {
      method: 'POST',
      actor: s.owner,
      payload: { skills: [{ name: 'One more' }] },
    });
    expect(batch.statusCode).toBe(409);
  });

  test('a batch adds what is new, in order, and passes over names already there', async () => {
    const s = await board();
    await added(s.ws, s.owner, 'Risk');
    const batch = await request(`${s.ws}/skills/batch`, {
      method: 'POST',
      actor: s.admin,
      payload: {
        skills: [
          { name: 'Finance and audit', description: 'Reading accounts' },
          { name: 'risk' },
          { name: 'Strategy' },
          { name: 'strategy ' },
        ],
      },
    });
    expect(batch.statusCode).toBe(200);
    expect(batch.json() as unknown).toEqual({ added: 2 });
    const names = (await matrix(s.ws, s.ana)).skills.map((skill) => skill.name);
    expect(names).toEqual(['Risk', 'Finance and audit', 'Strategy']);
    const again = await request(`${s.ws}/skills/batch`, {
      method: 'POST',
      actor: s.admin,
      payload: { skills: [{ name: 'Strategy' }] },
    });
    expect(again.json() as unknown).toEqual({ added: 0 });
  });

  test('a skill of another workspace is not found', async () => {
    const s = await board();
    const other = await board();
    const theirs = await added(other.ws, other.owner, 'Risk');
    const changed = await request(`${s.ws}/skills/${theirs.id}`, {
      method: 'PATCH',
      actor: s.owner,
      payload: { name: 'Mine now' },
    });
    expect(changed.statusCode).toBe(404);
    expect((await rate(s.ws, s.ana, theirs.id, 2)).statusCode).toBe(404);
    const removed = await request(`${s.ws}/skills/not-an-id`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBe(404);
  });
});

describe('ratings', () => {
  test('are your own: set, changed and taken off by you, read by every member', async () => {
    const s = await board();
    const risk = await added(s.ws, s.owner, 'Risk');
    await rated(s.ws, s.ana, risk.id, 1);
    await rated(s.ws, s.ana, risk.id, 2);
    expect(levelsOf(await matrix(s.ws, s.ben), s.ana.id)).toEqual([{ skillId: risk.id, level: 2 }]);
    await rated(s.ws, s.ana, risk.id, null);
    expect(levelsOf(await matrix(s.ws, s.ben), s.ana.id)).toEqual([]);
    await rated(s.ws, s.ana, risk.id, 0);
    expect(levelsOf(await matrix(s.ws, s.ana), s.ana.id)).toEqual([{ skillId: risk.id, level: 0 }]);
  });

  test('cannot be set for anyone else, by an owner or admin either', async () => {
    const s = await board();
    const risk = await added(s.ws, s.owner, 'Risk');
    await rated(s.ws, s.ana, risk.id, 0);
    for (const actor of [s.owner, s.admin, s.ben]) {
      const tried = await rate(s.ws, actor, risk.id, 2, { userId: s.ana.id });
      expect(tried.statusCode).toBe(200);
    }
    const m = await matrix(s.ws, s.owner);
    expect(levelsOf(m, s.ana.id)).toEqual([{ skillId: risk.id, level: 0 }]);
    expect(levelsOf(m, s.owner.id)).toEqual([{ skillId: risk.id, level: 2 }]);
  });

  test('need a level of 0, 1 or 2, or null', async () => {
    const s = await board();
    const risk = await added(s.ws, s.owner, 'Risk');
    for (const level of [3, -1, 1.5, '2', true]) {
      const tried = await request(`${s.ws}/skills/${risk.id}/rating`, {
        method: 'PUT',
        actor: s.ana,
        payload: { level },
      });
      expect(tried.statusCode).toBe(400);
    }
    const none = await request(`${s.ws}/skills/${risk.id}/rating`, {
      method: 'PUT',
      actor: s.ana,
      payload: {},
    });
    expect(none.statusCode).toBe(400);
  });

  test('go with their skill when it is taken off', async () => {
    const s = await board();
    const risk = await added(s.ws, s.owner, 'Risk');
    await rated(s.ws, s.ana, risk.id, 2);
    await request(`${s.ws}/skills/${risk.id}`, { method: 'DELETE', actor: s.owner });
    const { ownerDb } = await getHarness();
    const left = await ownerDb
      .select()
      .from(boardSkillRatings)
      .where(eq(boardSkillRatings.workspaceId, s.workspace.id));
    expect(left).toEqual([]);
  });
});

describe('cover', () => {
  test('counts everyone when nobody holds a voting seat, and marks a skill with no Strong as thin', async () => {
    const s = await board();
    const risk = await added(s.ws, s.owner, 'Risk');
    const law = await added(s.ws, s.owner, 'Law');
    await rated(s.ws, s.ana, risk.id, 2);
    await rated(s.ws, s.ben, risk.id, 1);
    await rated(s.ws, s.admin, risk.id, 1);
    await rated(s.ws, s.ana, law.id, 0);
    const m = await matrix(s.ws, s.ben);
    expect(m.board).toBe('everyone');
    expect(m.people.map((person) => person.name)).toEqual(['Admin', 'Ana', 'Ben', 'Owner']);
    expect(m.skills.map((skill) => [skill.name, skill.cover, skill.thin])).toEqual([
      ['Risk', { strong: 1, some: 2, none: 0, unrated: 1 }, false],
      ['Law', { strong: 0, some: 0, none: 1, unrated: 3 }, true],
    ]);
  });

  test('counts only voting seat holders today when anyone holds one', async () => {
    const s = await board();
    await addSeat(s.ws, s.owner, 'Chair', true, s.ana);
    await addSeat(s.ws, s.owner, 'Treasurer', true, s.ben);
    await addSeat(s.ws, s.owner, 'Archivist', false, s.admin);
    const risk = await added(s.ws, s.owner, 'Risk');
    await rated(s.ws, s.admin, risk.id, 2);
    await rated(s.ws, s.ana, risk.id, 1);
    const m = await matrix(s.ws, s.owner);
    expect(m.board).toBe('voting_seats');
    expect(m.people.filter((person) => person.votingSeat).map((person) => person.name)).toEqual([
      'Ana',
      'Ben',
    ]);
    expect(m.skills[0]?.cover).toEqual({ strong: 0, some: 1, none: 0, unrated: 1 });
    expect(m.skills[0]?.thin).toBe(true);
    await rated(s.ws, s.ben, risk.id, 2);
    const after = await matrix(s.ws, s.owner);
    expect(after.skills[0]?.cover).toEqual({ strong: 1, some: 1, none: 0, unrated: 0 });
    expect(after.skills[0]?.thin).toBe(false);
  });

  test('leaving or being removed deletes that person’s ratings, and only theirs', async () => {
    const s = await board();
    const risk = await added(s.ws, s.owner, 'Risk');
    await rated(s.ws, s.ana, risk.id, 2);
    await rated(s.ws, s.ben, risk.id, 1);
    await rated(s.ws, s.admin, risk.id, 2);
    const removed = await request(`${s.ws}/members/${s.ana.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBe(204);
    const left = await request(`${s.ws}/members/me`, { method: 'DELETE', actor: s.ben });
    expect(left.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    const kept = await ownerDb
      .select({ userId: boardSkillRatings.userId })
      .from(boardSkillRatings)
      .where(eq(boardSkillRatings.skillId, risk.id));
    expect(kept.map((row) => row.userId)).toEqual([s.admin.id]);
  });

  test('someone who left, and an observer, drop out of the matrix and its cover', async () => {
    const s = await board();
    const risk = await added(s.ws, s.owner, 'Risk');
    await rated(s.ws, s.ana, risk.id, 2);
    await rated(s.ws, s.ben, risk.id, 2);
    const removed = await request(`${s.ws}/members/${s.ana.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBe(204);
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
    const m = await matrix(s.ws, s.owner);
    expect(m.people.map((person) => person.name)).toEqual(['Admin', 'Owner']);
    expect(m.skills[0]?.cover).toEqual({ strong: 0, some: 0, none: 0, unrated: 2 });
    expect(m.skills[0]?.thin).toBe(true);
  });
});

describe('who reads and writes', () => {
  test('a guest, an agent and a stranger are refused', async () => {
    const s = await board();
    const risk = await added(s.ws, s.owner, 'Risk');
    const stranger = await createActor('Stranger');
    expect((await request(`${s.ws}/skills`, { actor: s.guest })).statusCode).toBe(403);
    expect((await rate(s.ws, s.guest, risk.id, 2)).statusCode).toBe(403);
    expect((await request(`${s.ws}/skills`, { actor: stranger })).statusCode).toBe(404);
    expect((await rate(s.ws, stranger, risk.id, 2)).statusCode).toBe(404);
    expect((await request(`${s.ws}/skills`, { headers: s.agent })).statusCode).toBe(403);
    const byAgent = await request(`${s.ws}/skills/${risk.id}/rating`, {
      method: 'PUT',
      headers: s.agent,
      payload: { level: 2 },
    });
    expect(byAgent.statusCode).toBe(403);
    const addByAgent = await request(`${s.ws}/skills`, {
      method: 'POST',
      headers: s.agent,
      payload: { name: 'Bots' },
    });
    expect(addByAgent.statusCode).toBe(403);
    const names = (await matrix(s.ws, s.owner)).people.map((person) => person.name);
    expect(names).not.toContain('Guest');
    expect(names).not.toContain('Skills bot');
  });

  test('with organization mode off, the matrix is not there', async () => {
    const s = await board({ organization: false });
    expect((await request(`${s.ws}/skills`, { actor: s.owner })).statusCode).toBe(404);
    expect((await add(s.ws, s.owner, { name: 'Risk' })).statusCode).toBe(404);
  });
});

describe('the trail', () => {
  test('names the skill, never anyone’s rating of it', async () => {
    const s = await board();
    const risk = await added(s.ws, s.owner, 'Risk');
    await request(`${s.ws}/skills/${risk.id}`, {
      method: 'PATCH',
      actor: s.owner,
      payload: { name: 'Risk and audit' },
    });
    await rated(s.ws, s.ana, risk.id, 2);
    await request(`${s.ws}/skills/batch`, {
      method: 'POST',
      actor: s.owner,
      payload: { skills: [{ name: 'Strategy' }] },
    });
    await request(`${s.ws}/skills/${risk.id}`, { method: 'DELETE', actor: s.owner });
    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.workspaceId, s.workspace.id), like(auditEvents.eventType, 'skill.%')),
      )
      .orderBy(asc(auditEvents.seq));
    expect(trail.map((row) => [row.eventType, JSON.parse(row.payload)])).toEqual([
      ['skill.added', { name: 'Risk' }],
      ['skill.changed', { name: 'Risk and audit' }],
      ['skill.rated', { name: 'Risk and audit' }],
      ['skill.batch_added', { count: 1 }],
      ['skill.removed', { name: 'Risk and audit' }],
    ]);
    expect(JSON.stringify(trail)).not.toContain('level');
  });
});
