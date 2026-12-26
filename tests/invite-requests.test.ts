import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { inviteRequests } from '@robis/database';
import {
  closeHarness,
  createActor,
  getHarness,
  request,
  resetDatabase,
  TEST_OPERATOR_DOMAIN,
} from './harness.ts';

/**
 * Asking for an invite code: anyone may ask, the answer is always the same,
 * one row per address, and only the people who run the server read or
 * remove the requests.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const ask = (payload: Record<string, unknown>) =>
  request('/public/invite-requests', { method: 'POST', payload });

async function stored() {
  const { ownerDb } = await getHarness();
  return ownerDb.select().from(inviteRequests);
}

const operator = () =>
  createActor('Operator', { email: `op-${Date.now()}@${TEST_OPERATOR_DOMAIN}` });

describe('asking for an invite code', () => {
  test('keeps one row per address, tidied, and asking again only updates the note', async () => {
    const first = await ask({ email: '  Ada@Example.COM ', note: 'A team of four' });
    expect(first.statusCode).toBe(202);
    expect(first.json() as unknown).toEqual({ ok: true });
    expect(first.headers['cache-control']).toBe('no-store');

    const again = await ask({ email: 'ada@example.com', note: 'Now a team of five' });
    expect(again.json() as unknown).toEqual({ ok: true });

    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.email).toBe('ada@example.com');
    expect(rows[0]?.note).toBe('Now a team of five');
  });

  test('a filled hidden field marks a bot: the same answer, nothing kept', async () => {
    const reply = await ask({ email: 'bot@example.com', website: 'http://spam.test' });
    expect(reply.statusCode).toBe(202);
    expect(reply.json() as unknown).toEqual({ ok: true });
    expect(await stored()).toHaveLength(0);
  });

  test('bots spend none of the hour’s budget, however much they write in the hidden field', async () => {
    for (let n = 0; n < 8; n++) {
      const bot = await ask({ email: `bot${n}@example.com`, website: 'x'.repeat(500) });
      expect(bot.statusCode).toBe(202);
    }
    for (let n = 0; n < 5; n++) {
      expect((await ask({ email: `person${n}@example.com` })).statusCode).toBe(202);
    }
    expect(await stored()).toHaveLength(5);
  });

  test('turns away what is not an address, a note over one line, and fields it does not know', async () => {
    expect((await ask({ email: 'not an address' })).statusCode).toBe(400);
    expect((await ask({ email: 'a@example.com', note: 'two\nlines' })).statusCode).toBe(400);
    expect((await ask({ email: 'a@example.com', note: 'x'.repeat(281) })).statusCode).toBe(400);
    expect((await ask({ email: 'a@example.com', admin: true })).statusCode).toBe(400);
    expect(await stored()).toHaveLength(0);
  });

  test('one network asks a handful of times an hour, then waits', async () => {
    for (let n = 0; n < 5; n++) {
      expect((await ask({ email: `person${n}@example.com` })).statusCode).toBe(202);
    }
    expect((await ask({ email: 'person6@example.com' })).statusCode).toBe(429);
    expect(await stored()).toHaveLength(5);
  });

  test('requests older than 90 days are cleared when someone next asks', async () => {
    const { ownerDb } = await getHarness();
    await ownerDb.insert(inviteRequests).values({
      email: 'old@example.com',
      createdAt: new Date(Date.now() - 91 * 86_400_000),
    });
    await ask({ email: 'new@example.com' });
    expect((await stored()).map((row) => row.email)).toEqual(['new@example.com']);
  });
});

describe('reading the requests', () => {
  test('is for the people who run the server: others are refused, strangers asked to sign in', async () => {
    await ask({ email: 'ada@example.com' });
    expect((await request('/invite-requests')).statusCode).toBe(401);
    const member = await createActor();
    const refused = await request('/invite-requests', { actor: member });
    expect(refused.statusCode).toBe(403);
    expect(refused.body).not.toContain('ada@example.com');
  });

  test('an operator sees them newest first, and removes one once it is answered', async () => {
    const { ownerDb } = await getHarness();
    await ownerDb.insert(inviteRequests).values([
      { email: 'older@example.com', createdAt: new Date(Date.now() - 86_400_000) },
      { email: 'newer@example.com', note: 'Design team' },
    ]);
    const op = await operator();

    const listed = await request('/invite-requests', { actor: op });
    expect(listed.statusCode).toBe(200);
    expect(listed.headers['cache-control']).toBe('no-store');
    const { requests } = listed.json() as {
      requests: { id: string; email: string; note: string | null }[];
    };
    expect(requests.map((row) => row.email)).toEqual(['newer@example.com', 'older@example.com']);
    expect(requests[0]?.note).toBe('Design team');

    const member = await createActor();
    const target = requests[1]!.id;
    expect(
      (await request(`/invite-requests/${target}`, { method: 'DELETE', actor: member })).statusCode,
    ).toBe(403);
    expect(
      (await request(`/invite-requests/${target}`, { method: 'DELETE', actor: op })).statusCode,
    ).toBe(204);
    expect((await stored()).map((row) => row.email)).toEqual(['newer@example.com']);
  });
});
