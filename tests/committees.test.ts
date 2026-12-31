import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, committeeMembers, committees } from '@robis/database';
import { COMMITTEE_MEMBERS_MAX, COMMITTEE_PURPOSE_MAX, COMMITTEES_MAX } from '@robis/shared';
import { and, asc, eq, like } from 'drizzle-orm';
import {
  board,
  create,
  created,
  makeDocument,
  patch,
  register,
  remove,
} from './committees-fixture.ts';
import { daysFrom, today } from './delegations-fixture.ts';
import { closeHarness, createActor, getHarness, request, resetDatabase } from './harness.ts';

/**
 * The register of board committees (organization mode): owners and admins
 * add, change and remove committees and set who sits on them; every member
 * reads the register, with a mark on the committees they sit on; guests,
 * agents and strangers take no part. Leaving takes a person off every
 * committee and clears them as chair.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

describe('the register', () => {
  test('is kept by owners and admins, read by every member in the order added, marking yours', async () => {
    const s = await board();
    const audit = await created(s, s.owner, {
      name: 'Audit',
      purpose: 'Oversees the accounts and the auditors.',
      chairId: s.ana.id,
      memberIds: [s.ben.id, s.admin.id, s.ben.id],
      termsReviewOn: daysFrom(today(), 30),
    });
    expect(audit).toMatchObject({
      name: 'Audit',
      purpose: 'Oversees the accounts and the auditors.',
      chair: { userId: s.ana.id, name: 'Ana' },
      members: [
        { userId: s.admin.id, name: 'Adam Admin' },
        { userId: s.ben.id, name: 'Ben' },
      ],
      termsDocument: null,
      termsReviewOn: daysFrom(today(), 30),
      reviewDue: false,
      mine: false,
    });
    const pay = await created(s, s.admin, { name: 'Remuneration' });
    expect(pay).toMatchObject({ purpose: null, chair: null, members: [], mine: false });

    const anas = await register(s, s.ana);
    expect(anas.canManage).toBe(false);
    expect(anas.today).toBe(today());
    expect(anas.committees.map((c) => [c.name, c.mine])).toEqual([
      ['Audit', true],
      ['Remuneration', false],
    ]);
    expect((await register(s, s.admin)).canManage).toBe(true);

    const changed = await patch(s, s.admin, pay.id, {
      name: 'Remuneration and nominations',
      memberIds: [s.ana.id],
      termsReviewOn: today(),
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json().committee).toMatchObject({
      name: 'Remuneration and nominations',
      members: [{ userId: s.ana.id, name: 'Ana' }],
      reviewDue: true,
    });
    const moved = await patch(s, s.owner, audit.id, { chairId: null, memberIds: [s.ana.id] });
    expect(moved.json().committee).toMatchObject({
      chair: null,
      members: [{ userId: s.ana.id, name: 'Ana' }],
    });
    expect((await register(s, s.ben)).committees.every((c) => !c.mine)).toBe(true);

    expect((await remove(s, s.owner, audit.id)).statusCode).toBe(204);
    expect((await register(s, s.ana)).committees.map((c) => c.name)).toEqual([
      'Remuneration and nominations',
    ]);
    const { ownerDb } = await getHarness();
    const places = await ownerDb
      .select()
      .from(committeeMembers)
      .where(eq(committeeMembers.committeeId, audit.id));
    expect(places).toEqual([]);
    expect((await remove(s, s.owner, audit.id)).statusCode).toBe(404);
  });

  test('cannot be changed by a member, a guest, an agent or a stranger', async () => {
    const s = await board();
    const stranger = await createActor('Stranger');
    const audit = await created(s, s.owner, { name: 'Audit' });
    for (const actor of [s.ana, s.guest]) {
      expect((await create(s, actor, { name: 'Mine' })).statusCode).toBe(403);
      expect((await patch(s, actor, audit.id, { name: 'Mine now' })).statusCode).toBe(403);
      expect((await remove(s, actor, audit.id)).statusCode).toBe(403);
    }
    expect((await patch(s, stranger, audit.id, { name: 'Mine now' })).statusCode).toBe(404);
    expect((await remove(s, stranger, audit.id)).statusCode).toBe(404);
    const byAgent = await request(`${s.ws}/committees`, {
      method: 'POST',
      headers: s.agent.headers,
      payload: { name: 'Bots' },
    });
    expect(byAgent.statusCode).toBe(403);
    const removedByAgent = await request(`${s.ws}/committees/${audit.id}`, {
      method: 'DELETE',
      headers: s.agent.headers,
    });
    expect(removedByAgent.statusCode).toBe(403);
    expect((await register(s, s.owner)).committees.map((c) => c.name)).toEqual(['Audit']);
  });

  test('is read by members and up only, and is not there with organization mode off', async () => {
    const s = await board();
    const stranger = await createActor('Stranger');
    expect((await request(`${s.ws}/committees`, { actor: s.guest })).statusCode).toBe(403);
    expect((await request(`${s.ws}/committees`, { headers: s.agent.headers })).statusCode).toBe(
      403,
    );
    expect((await request(`${s.ws}/committees`, { actor: stranger })).statusCode).toBe(404);
    expect((await request(`${s.ws}/committees`, { actor: s.ana })).statusCode).toBe(200);

    const off = await board({ organization: false, name: 'Plain team' });
    expect((await request(`${off.ws}/committees`, { actor: off.owner })).statusCode).toBe(404);
    expect((await create(off, off.owner, { name: 'Audit' })).statusCode).toBe(404);
  });

  test('needs a short name, a short purpose, at most 30 members and a real day', async () => {
    const s = await board();
    const many = Array.from(
      { length: COMMITTEE_MEMBERS_MAX + 1 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    );
    for (const payload of [
      {},
      { name: '' },
      { name: '   ' },
      { name: 'x'.repeat(81) },
      { name: 'Audit', purpose: 'x'.repeat(COMMITTEE_PURPOSE_MAX + 1) },
      { name: 'Audit', memberIds: many },
      { name: 'Audit', memberIds: ['not-an-id'] },
      { name: 'Audit', chairId: 'not-an-id' },
      { name: 'Audit', termsReviewOn: 'next spring' },
    ]) {
      expect((await create(s, s.owner, payload)).statusCode).toBe(400);
    }
    const tidy = await created(s, s.owner, { name: '  Audit \n and  risk ', purpose: '   ' });
    expect(tidy).toMatchObject({ name: 'Audit and risk', purpose: null });
    expect((await patch(s, s.owner, tidy.id, {})).statusCode).toBe(400);
  });

  test('holds one name once, whatever its case', async () => {
    const s = await board();
    const audit = await created(s, s.owner, { name: 'Audit' });
    const pay = await created(s, s.owner, { name: 'Remuneration' });
    const again = await create(s, s.admin, { name: 'AUDIT' });
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('committee_exists');
    const clash = await patch(s, s.owner, pay.id, { name: 'audit' });
    expect(clash.statusCode).toBe(409);
    expect(clash.json().error).toBe('committee_exists');
    expect((await patch(s, s.owner, audit.id, { name: 'AUDIT' })).statusCode).toBe(200);
  });

  test(`holds at most ${COMMITTEES_MAX} committees`, async () => {
    const s = await board();
    const { ownerDb } = await getHarness();
    await ownerDb.insert(committees).values(
      Array.from({ length: COMMITTEES_MAX }, (_, i) => ({
        workspaceId: s.workspace.id,
        name: `Committee ${i + 1}`,
      })),
    );
    const full = await create(s, s.owner, { name: 'One more' });
    expect(full.statusCode).toBe(409);
    expect(full.json().error).toBe('committees_full');
    const [first] = await ownerDb
      .select({ id: committees.id })
      .from(committees)
      .where(and(eq(committees.workspaceId, s.workspace.id), eq(committees.name, 'Committee 1')));
    expect((await remove(s, s.owner, first?.id ?? '')).statusCode).toBe(204);
    expect((await create(s, s.owner, { name: 'One more' })).statusCode).toBe(201);
  });

  test('seats only people on the roster here as chair or member', async () => {
    const s = await board();
    const other = await board({ name: 'Elsewhere' });
    const outsiders = [s.guest.id, s.agent.id, other.ben.id];
    for (const userId of outsiders) {
      for (const payload of [{ chairId: userId }, { memberIds: [s.ana.id, userId] }]) {
        const tried = await create(s, s.owner, { name: 'Audit', ...payload });
        expect(tried.statusCode).toBe(400);
        expect(tried.json().error).toBe('bad_person');
      }
    }
    const audit = await created(s, s.owner, { name: 'Audit', memberIds: [s.ana.id] });
    const moved = await patch(s, s.owner, audit.id, { memberIds: [other.ana.id] });
    expect(moved.statusCode).toBe(400);
    expect((await register(s, s.ana)).committees[0]?.members).toEqual([
      { userId: s.ana.id, name: 'Ana' },
    ]);
  });

  test('keeps the chair apart from the members, whatever the request names', async () => {
    const s = await board();
    const audit = await created(s, s.owner, {
      name: 'Audit',
      chairId: s.ana.id,
      memberIds: [s.ana.id, s.ben.id],
    });
    expect(audit.chair?.userId).toBe(s.ana.id);
    expect(audit.members.map((m) => m.userId)).toEqual([s.ben.id]);
    expect((await patch(s, s.owner, audit.id, { chairId: s.ben.id })).statusCode).toBe(200);
    const [after] = (await register(s, s.owner)).committees;
    expect(after?.chair?.userId).toBe(s.ben.id);
    expect(after?.members).toEqual([]);
  });

  test('links terms of reference only to a published document here, shown to those who may open it', async () => {
    const s = await board();
    const other = await board({ name: 'Elsewhere' });
    const theirs = await makeDocument(other, other.owner, 'Their terms');
    const draft = await makeDocument(s, s.owner, 'Not yet', { draft: true });
    const hush = await request(`${s.ws}/projects`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Hush', key: 'HUSH', private: true },
    });
    expect(hush.statusCode).toBe(201);
    const hidden = await makeDocument(s, s.owner, 'Audit terms', {
      projectId: hush.json().project.id,
    });
    for (const [actor, documentId] of [
      [s.owner, theirs],
      [s.owner, draft],
      [s.admin, hidden],
    ] as const) {
      const tried = await create(s, actor, { name: 'Audit', termsDocumentId: documentId });
      expect(tried.statusCode).toBe(400);
      expect(tried.json().error).toBe('bad_document');
    }
    const audit = await created(s, s.owner, { name: 'Audit', termsDocumentId: hidden });
    expect(audit.termsDocument).toEqual({ id: hidden, title: 'Audit terms' });
    expect((await register(s, s.ana)).committees[0]?.termsDocument).toBeNull();
    const open = await makeDocument(s, s.owner, 'Open terms');
    const linked = await patch(s, s.admin, audit.id, { termsDocumentId: open });
    expect(linked.json().committee.termsDocument).toEqual({ id: open, title: 'Open terms' });
    expect((await register(s, s.ana)).committees[0]?.termsDocument?.id).toBe(open);
    const moved = await patch(s, s.owner, audit.id, { termsDocumentId: theirs });
    expect(moved.statusCode).toBe(400);
  });

  test('another workspace’s committee is not found', async () => {
    const s = await board();
    const other = await board({ name: 'Elsewhere' });
    const theirs = await created(other, other.owner, { name: 'Audit' });
    expect((await patch(s, s.owner, theirs.id, { name: 'Ours now' })).statusCode).toBe(404);
    expect((await remove(s, s.owner, theirs.id)).statusCode).toBe(404);
    expect((await remove(s, s.owner, 'not-an-id')).statusCode).toBe(404);
    expect((await register(other, other.owner)).committees.map((c) => c.name)).toEqual(['Audit']);
    expect((await register(s, s.owner)).committees).toEqual([]);
  });

  test('a committee cannot point into another workspace, whatever the code above does', async () => {
    const s = await board();
    const other = await board({ name: 'Elsewhere' });
    const theirs = await created(other, other.owner, { name: 'Audit' });
    const theirDoc = await makeDocument(other, other.owner, 'Their terms');
    const { ownerDb } = await getHarness();
    await expect(
      ownerDb
        .insert(committeeMembers)
        .values({ committeeId: theirs.id, workspaceId: s.workspace.id, userId: s.ana.id })
        .execute(),
    ).rejects.toThrow();
    await expect(
      ownerDb
        .insert(committees)
        .values({ workspaceId: s.workspace.id, name: 'Sneaky', termsDocumentId: theirDoc })
        .execute(),
    ).rejects.toThrow();
  });
});

describe('leaving', () => {
  test('takes a person off every committee here and clears them as chair, removed or by choice', async () => {
    const s = await board();
    const other = await board({ name: 'Elsewhere' });
    const audit = await created(s, s.owner, {
      name: 'Audit',
      chairId: s.ana.id,
      memberIds: [s.ben.id, s.admin.id],
    });
    const pay = await created(s, s.owner, {
      name: 'Remuneration',
      chairId: s.ben.id,
      memberIds: [s.ana.id],
    });
    // Someone in another workspace keeps their place there.
    const elsewhere = await created(other, other.owner, {
      name: 'Audit',
      chairId: other.ana.id,
    });

    const removed = await request(`${s.ws}/members/${s.ana.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBe(204);
    const left = await request(`${s.ws}/members/me`, { method: 'DELETE', actor: s.ben });
    expect(left.statusCode).toBe(204);

    const read = await register(s, s.admin);
    expect(read.committees.map((c) => [c.id, c.chair, c.members.map((m) => m.name)])).toEqual([
      [audit.id, null, ['Adam Admin']],
      [pay.id, null, []],
    ]);
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select({ chairId: committees.chairId })
      .from(committees)
      .where(eq(committees.workspaceId, s.workspace.id))
      .orderBy(asc(committees.createdAt));
    expect(rows).toEqual([{ chairId: null }, { chairId: null }]);
    const places = await ownerDb
      .select({ userId: committeeMembers.userId })
      .from(committeeMembers)
      .where(eq(committeeMembers.workspaceId, s.workspace.id));
    expect(places).toEqual([{ userId: s.admin.id }]);
    expect((await register(other, other.owner)).committees[0]).toMatchObject({
      id: elsewhere.id,
      chair: { userId: other.ana.id },
    });
  });
});

describe('being made a guest', () => {
  test('takes a person off every committee and clears them as chair, so nothing returns with a new role', async () => {
    const s = await board();
    const audit = await created(s, s.owner, {
      name: 'Audit',
      chairId: s.ana.id,
      memberIds: [s.ben.id],
    });
    await created(s, s.owner, { name: 'Remuneration', memberIds: [s.ana.id, s.ben.id] });
    for (const role of ['GUEST', 'MEMBER']) {
      const changed = await request(`${s.ws}/members/${s.ana.id}`, {
        method: 'PATCH',
        actor: s.owner,
        payload: { role },
      });
      expect(changed.statusCode).toBe(200);
    }
    const read = await register(s, s.owner);
    expect(read.committees.map((c) => [c.chair, c.members.map((m) => m.userId)])).toEqual([
      [null, [s.ben.id]],
      [null, [s.ben.id]],
    ]);
    expect(read.committees[0]?.id).toBe(audit.id);
  });
});

describe('the trail', () => {
  test('names the committee, nothing more', async () => {
    const s = await board();
    const audit = await created(s, s.owner, {
      name: 'Audit',
      purpose: 'Oversees the accounts.',
      chairId: s.ana.id,
      memberIds: [s.ben.id],
    });
    await patch(s, s.admin, audit.id, { name: 'Audit and risk', memberIds: [] });
    await remove(s, s.owner, audit.id);
    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, s.workspace.id),
          like(auditEvents.eventType, 'committee.%'),
        ),
      )
      .orderBy(asc(auditEvents.seq));
    expect(trail.map((row) => [row.eventType, JSON.parse(row.payload)])).toEqual([
      ['committee.added', { name: 'Audit' }],
      ['committee.changed', { name: 'Audit and risk' }],
      ['committee.removed', { name: 'Audit and risk' }],
    ]);
    const words = JSON.stringify(trail);
    expect(words).not.toContain('Oversees');
    expect(words).not.toContain(s.ana.id);
    expect(words).not.toContain(s.ben.id);
  });
});
