import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents } from '@robis/database';
import { RISK_TITLE_MAX } from '@robis/shared';
import { asc, eq } from 'drizzle-orm';
import { closeHarness, getHarness, request, resetDatabase } from './harness.ts';
import {
  added,
  addRisk,
  changeRisk,
  noticesOf,
  office,
  type RiskBody,
  register,
} from './risks-fixture.ts';

/**
 * The risk register: members, admins and owners add and change risks,
 * numbered RISK-n in each workspace; guests and agents read it; a stranger
 * finds nothing. An owner is a person in the workspace, told when someone
 * else makes them one.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const supplier = { title: 'Supplier fails', likelihood: 3, impact: 4 };

describe('adding a risk', () => {
  test('a member adds one, keyed RISK-1, open, scored likelihood times impact', async () => {
    const s = await office();
    const risk = await added(s, s.ana, {
      ...supplier,
      description: 'Our one printer supplier.',
      mitigation: 'Find a second supplier.',
      reviewOn: '2027-02-01',
    });
    expect(risk).toMatchObject({
      number: 1,
      key: 'RISK-1',
      title: 'Supplier fails',
      likelihood: 3,
      impact: 4,
      score: 12,
      status: 'open',
      ownerId: null,
      mitigation: 'Find a second supplier.',
      reviewOn: '2027-02-01',
      closedAt: null,
    });
    const got = await request(`${s.ws}/risks/${risk.id}`, { actor: s.ben });
    expect(got.statusCode).toBe(200);
    expect(got.json().risk.key).toBe('RISK-1');
  });

  test('numbers count up in each workspace on its own', async () => {
    const s = await office();
    expect((await added(s, s.ana, supplier)).key).toBe('RISK-1');
    expect((await added(s, s.ben, { ...supplier, title: 'Hall floods' })).key).toBe('RISK-2');
    const theirs = await added(s, s.stranger, supplier, s.elsewhere);
    expect(theirs.key).toBe('RISK-1');
  });

  test.each([
    ['a word the API does not know', { ...supplier, colour: 'red' }],
    ['a likelihood of 0', { ...supplier, likelihood: 0 }],
    ['an impact of 6', { ...supplier, impact: 6 }],
    ['a rating that is not whole', { ...supplier, impact: 2.5 }],
    ['no title', { ...supplier, title: '   ' }],
    ['a title too long', { ...supplier, title: 'x'.repeat(RISK_TITLE_MAX + 1) }],
    ['an unknown status', { ...supplier, status: 'forgotten' }],
    ['no likelihood', { title: 'Supplier fails', impact: 4 }],
  ])('refuses %s', async (_why, body) => {
    const s = await office();
    expect((await addRisk(s, s.ana, body)).statusCode).toBe(400);
    expect(await register(s, s.owner)).toEqual([]);
  });

  test('a risk added closed says when it closed', async () => {
    const s = await office();
    const risk = await added(s, s.ana, { ...supplier, status: 'closed' });
    expect(risk.closedAt).not.toBeNull();
  });
});

describe('changing a risk', () => {
  test('changes only what is sent, and keeps when it closed until it opens again', async () => {
    const s = await office();
    const risk = await added(s, s.ana, { ...supplier, mitigation: 'Find a second supplier.' });
    const moved = await changeRisk(s, s.ben, risk.id, { likelihood: 5, status: 'mitigating' });
    expect(moved.statusCode).toBe(200);
    expect(moved.json().risk).toMatchObject({
      likelihood: 5,
      impact: 4,
      score: 20,
      status: 'mitigating',
      mitigation: 'Find a second supplier.',
      closedAt: null,
    });
    const closed = (await changeRisk(s, s.ana, risk.id, { status: 'closed' })).json()
      .risk as RiskBody;
    expect(closed.closedAt).not.toBeNull();
    const still = (await changeRisk(s, s.ana, risk.id, { mitigation: null })).json()
      .risk as RiskBody;
    expect(still.closedAt).toBe(closed.closedAt);
    expect(still.mitigation).toBeNull();
    const reopened = (await changeRisk(s, s.ana, risk.id, { status: 'open' })).json()
      .risk as RiskBody;
    expect(reopened.closedAt).toBeNull();
  });

  test('refuses an empty change, or a word it does not know', async () => {
    const s = await office();
    const risk = await added(s, s.ana, supplier);
    expect((await changeRisk(s, s.ana, risk.id, {})).statusCode).toBe(400);
    expect((await changeRisk(s, s.ana, risk.id, { number: 9 })).statusCode).toBe(400);
  });

  test('the trail says who added and changed it, and which fields, by key', async () => {
    const s = await office();
    const risk = await added(s, s.ana, supplier);
    await changeRisk(s, s.ana, risk.id, { status: 'accepted', impact: 2 });
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select({ type: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.entityId, risk.id))
      .orderBy(asc(auditEvents.createdAt));
    expect(rows.map((row) => row.type)).toEqual(['risk.created', 'risk.updated']);
    expect(JSON.parse(String(rows[1]?.payload))).toEqual({
      number: 1,
      key: 'RISK-1',
      title: 'Supplier fails',
      fields: ['impact', 'status'],
    });
  });
});

describe('who may', () => {
  test('admins and owners add and change risks too', async () => {
    const s = await office();
    const risk = await added(s, s.admin, supplier);
    expect((await changeRisk(s, s.owner, risk.id, { impact: 1 })).statusCode).toBe(200);
  });

  test('a guest reads the register and may change nothing', async () => {
    const s = await office();
    const risk = await added(s, s.ana, supplier);
    expect((await register(s, s.guest)).map((r) => r.key)).toEqual(['RISK-1']);
    expect((await addRisk(s, s.guest, supplier)).statusCode).toBe(403);
    expect((await changeRisk(s, s.guest, risk.id, { impact: 1 })).statusCode).toBe(403);
  });

  test('an agent reads the register and may change nothing', async () => {
    const s = await office();
    const risk = await added(s, s.ana, supplier);
    const read = await request(`${s.ws}/risks/${risk.id}`, { headers: s.agent.headers });
    expect(read.statusCode).toBe(200);
    expect((await addRisk(s, null, supplier)).statusCode).toBe(403);
    expect((await changeRisk(s, null, risk.id, { impact: 1 })).statusCode).toBe(403);
  });

  test('a stranger finds nothing, and a risk is not found from another workspace', async () => {
    const s = await office();
    const risk = await added(s, s.ana, supplier);
    expect((await request(`${s.ws}/risks`, { actor: s.stranger })).statusCode).toBe(404);
    expect((await request(`${s.ws}/risks/${risk.id}`, { actor: s.stranger })).statusCode).toBe(404);
    expect((await addRisk(s, s.stranger, supplier)).statusCode).toBe(404);
    const fromElsewhere = await request(`${s.elsewhere}/risks/${risk.id}`, { actor: s.stranger });
    expect(fromElsewhere.statusCode).toBe(404);
    const changed = await request(`${s.elsewhere}/risks/${risk.id}`, {
      method: 'PATCH',
      actor: s.stranger,
      payload: { impact: 1 },
    });
    expect(changed.statusCode).toBe(404);
    expect((await request(`${s.ws}/risks/not-an-id`, { actor: s.ana })).statusCode).toBe(404);
  });
});

describe('the owner', () => {
  test('must be a person in this workspace today', async () => {
    const s = await office();
    for (const ownerId of [s.stranger.id, s.agent.id]) {
      const refused = await addRisk(s, s.ana, { ...supplier, ownerId });
      expect(refused.statusCode).toBe(400);
      expect(refused.json().error).toBe('bad_owner');
    }
    const risk = await added(s, s.ana, supplier);
    const refused = await changeRisk(s, s.ana, risk.id, { ownerId: s.stranger.id });
    expect(refused.json().error).toBe('bad_owner');
    const named = await changeRisk(s, s.ana, risk.id, { ownerId: s.guest.id });
    expect(named.json().risk).toMatchObject({ ownerId: s.guest.id, ownerName: 'Gus Guest' });
  });

  test('who has left reads as no owner, and the list by owner leaves them out', async () => {
    const s = await office();
    const risk = await added(s, s.ana, { ...supplier, ownerId: s.ben.id });
    const removed = await request(`${s.ws}/members/${s.ben.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
    const shown = await request(`${s.ws}/risks/${risk.id}`, { actor: s.ana });
    expect(shown.json().risk).toMatchObject({ ownerId: null, ownerName: null });
    expect(await register(s, s.ana, `?ownerId=${s.ben.id}`)).toEqual([]);
  });

  test('is told when someone else makes them the owner, never when they take it on', async () => {
    const s = await office();
    const risk = await added(s, s.ana, { ...supplier, ownerId: s.ben.id });
    expect(await noticesOf(s.ben.id)).toEqual([
      {
        actorId: s.ana.id,
        riskId: risk.id,
        riskKey: 'RISK-1',
        title: 'Supplier fails',
        change: 'risk_owner',
      },
    ]);
    // Another change with the same owner tells nobody again.
    await changeRisk(s, s.ana, risk.id, { impact: 5, ownerId: s.ben.id });
    expect(await noticesOf(s.ben.id)).toHaveLength(1);
    // Taking it on yourself: nobody to tell.
    await added(s, s.ana, { ...supplier, ownerId: s.ana.id });
    await changeRisk(s, s.ben, risk.id, { ownerId: s.ben.id });
    expect(await noticesOf(s.ana.id)).toEqual([]);
    const inbox = await request('/notifications', { actor: s.ben });
    expect(inbox.json().notifications.map((n: { kind: string }) => n.kind)).toEqual(['risk']);
  });

  test('is not told when they have turned risk notices off', async () => {
    const s = await office();
    for (const channel of ['in_app', 'email', 'push']) {
      const off = await request('/me/notification-settings', {
        method: 'PUT',
        actor: s.ben,
        payload: { kind: 'risk', channel, enabled: false },
      });
      expect(off.statusCode).toBe(200);
    }
    await added(s, s.ana, { ...supplier, ownerId: s.ben.id });
    expect(await noticesOf(s.ben.id)).toEqual([]);
  });
});

describe('the list', () => {
  test('highest score first, filtered by status and owner', async () => {
    const s = await office();
    await added(s, s.ana, { title: 'Low', likelihood: 1, impact: 2 });
    await added(s, s.ana, { title: 'High', likelihood: 5, impact: 4, ownerId: s.ben.id });
    await added(s, s.ana, { title: 'Gone', likelihood: 5, impact: 5, status: 'closed' });
    await added(s, s.ana, {
      title: 'Middle',
      likelihood: 3,
      impact: 3,
      status: 'accepted',
      ownerId: s.ben.id,
    });
    const titles = async (query: string) => (await register(s, s.ana, query)).map((r) => r.title);
    expect(await titles('')).toEqual(['Gone', 'High', 'Middle', 'Low']);
    expect(await titles('?status=standing')).toEqual(['High', 'Middle', 'Low']);
    expect(await titles('?status=closed')).toEqual(['Gone']);
    expect(await titles(`?ownerId=${s.ben.id}`)).toEqual(['High', 'Middle']);
    expect(await titles(`?status=accepted&ownerId=${s.ben.id}`)).toEqual(['Middle']);
  });
});
