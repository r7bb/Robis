import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { workspaces } from '@robis/database';
import { eq } from 'drizzle-orm';
import { board, created, daysFrom, today } from './delegations-fixture.ts';
import { type Actor, closeHarness, getHarness, request, resetDatabase } from './harness.ts';

/**
 * Your day's delegations to review: owners and admins see those whose
 * review day has come and that have not ended, in every workspace where
 * they keep the register; members, guests and agents see none.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Review = { id: string; what: string; workspaceName: string; reviewOn: string };

async function reviews(actor: Actor, on = today()): Promise<Review[]> {
  const got = await request(`/me/delegation-reviews?on=${on}`, { actor });
  expect(got.statusCode).toBe(200);
  return got.json().delegations as Review[];
}

describe('Your day', () => {
  test('lists for owners and admins the delegations due for review and not ended, the longest waiting first', async () => {
    const s = await board();
    const day = today();
    const to = { kind: 'person', userId: s.ana.id };
    await created(s, s.owner, { what: 'Due today', to, reviewOn: day });
    await created(s, s.owner, {
      what: 'Long overdue',
      to,
      startsOn: daysFrom(day, -60),
      reviewOn: daysFrom(day, -20),
    });
    await created(s, s.owner, { what: 'Next week', to, reviewOn: daysFrom(day, 7) });
    await created(s, s.owner, {
      what: 'Ran out',
      to,
      startsOn: daysFrom(day, -60),
      endsOn: daysFrom(day, -1),
      reviewOn: daysFrom(day, -30),
    });
    const stopped = await created(s, s.owner, { what: 'Stopped', to, reviewOn: day });
    const ended = await request(`${s.ws}/delegations/${stopped.id}/end`, {
      method: 'POST',
      actor: s.owner,
    });
    expect(ended.statusCode).toBe(200);
    await created(s, s.owner, { what: 'Not yet', to, startsOn: daysFrom(day, 3), reviewOn: day });

    const other = await board({ name: 'Another board' });
    for (const actor of [s.owner, s.admin]) {
      expect((await reviews(actor)).map((r) => [r.what, r.workspaceName])).toEqual([
        ['Long overdue', 'Harbour Trust'],
        ['Due today', 'Harbour Trust'],
        ['Not yet', 'Harbour Trust'],
      ]);
    }
    expect((await reviews(s.owner, daysFrom(day, 7))).map((r) => r.what)).toContain('Next week');
    // Only where they keep the register: the other board's owner sees nothing here.
    expect(await reviews(other.owner)).toEqual([]);
  });

  test('a member, a guest and an agent see none, nor anyone where organization mode is off', async () => {
    const s = await board();
    const day = today();
    await created(s, s.owner, {
      what: 'Approve spending',
      to: { kind: 'person', userId: s.ana.id },
      reviewOn: day,
    });
    expect(await reviews(s.ana)).toEqual([]);
    expect(await reviews(s.guest)).toEqual([]);
    const asAgent = await request(`/me/delegation-reviews?on=${day}`, { headers: s.agent.headers });
    // A workspace token reads no list across workspaces; were it let in, it would find none.
    expect(asAgent.json().delegations ?? []).toEqual([]);
    expect(await reviews(s.owner)).toHaveLength(1);

    const { ownerDb } = await getHarness();
    await ownerDb
      .update(workspaces)
      .set({ organizationMode: false })
      .where(eq(workspaces.id, s.workspace.id));
    expect(await reviews(s.owner)).toEqual([]);
    expect(
      (await request('/me/delegation-reviews?on=someday', { actor: s.owner })).statusCode,
    ).toBe(400);
  });
});
