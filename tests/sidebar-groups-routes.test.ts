import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { users } from '@robis/database';
import { eq } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Your sidebar's groups: kept with your account, yours alone to read and
 * change, only known groups saved, a stored group since removed ignored,
 * and the usual rail stored as nothing at all.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const PATH = '/auth/me/sidebar-groups';
/** One more save than the limit allows in a minute. */
const SAVES_PAST_LIMIT = 61;
const NONE = { open: [], hidden: [] };

const read = (actor?: Actor) => request(PATH, { actor });
const save = (actor: Actor | undefined, payload: unknown) =>
  request(PATH, { method: 'PUT', payload, actor });

const chosen = { open: ['know', 'plan'], hidden: ['plan'] };
/** As read back: in the rail's order. */
const chosenRead = { open: ['plan', 'know'], hidden: ['plan'] };

describe('your groups', () => {
  test('are none until you change them, then read back as saved', async () => {
    const alice = await createActor('Alice');
    expect((await read(alice)).json() as unknown).toEqual(NONE);

    const saved = await save(alice, chosen);
    expect(saved.statusCode).toBe(200);
    expect(saved.json() as unknown).toEqual(chosenRead);
    expect((await read(alice)).json() as unknown).toEqual(chosenRead);
  });

  test('saving the usual rail stores nothing, so a group added later reaches you', async () => {
    const alice = await createActor('Alice');
    await save(alice, chosen);
    await save(alice, NONE);
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select({ groups: users.sidebarGroups })
      .from(users)
      .where(eq(users.id, alice.id));
    expect(row?.groups).toBeNull();
  });

  test('a group stored that has since been removed is ignored on reading', async () => {
    const alice = await createActor('Alice');
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(users)
      .set({ sidebarGroups: { open: ['retired', 'know', 'know'], hidden: 'plan' } })
      .where(eq(users.id, alice.id));
    expect((await read(alice)).json() as unknown).toEqual({ open: ['know'], hidden: [] });
  });

  test('a state saved while Talk was a group reads with Talk left out', async () => {
    const alice = await createActor('Alice');
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(users)
      .set({ sidebarGroups: { open: ['talk', 'know'], hidden: ['talk', 'plan'] } })
      .where(eq(users.id, alice.id));
    expect((await read(alice)).json() as unknown).toEqual({ open: ['know'], hidden: ['plan'] });
  });
});

describe('what is accepted', () => {
  test('only known groups, each once, in both lists', async () => {
    const alice = await createActor('Alice');
    const refusals = [
      { open: ['retired'], hidden: [] },
      { open: ['plan', 'plan'], hidden: [] },
      { open: ['plan'] },
      { open: 'plan', hidden: [] },
      { open: ['plan', 'know', 'plan'], hidden: [] },
    ];
    for (const payload of refusals) {
      expect((await save(alice, payload)).statusCode).toBe(400);
    }
    expect((await read(alice)).json() as unknown).toEqual(NONE);
  });

  test('Talk, a group no more, is taken from a page open from before and dropped', async () => {
    const alice = await createActor('Alice');
    const saved = await save(alice, { open: ['talk', 'know'], hidden: ['talk'] });
    expect(saved.statusCode).toBe(200);
    expect(saved.json() as unknown).toEqual({ open: ['know'], hidden: [] });
    expect((await read(alice)).json() as unknown).toEqual({ open: ['know'], hidden: [] });
  });

  test('saves are rate limited', async () => {
    const alice = await createActor('Alice');
    let last = 0;
    for (let n = 0; n < SAVES_PAST_LIMIT; n++) last = (await save(alice, chosen)).statusCode;
    expect(last).toBe(429);
  });
});

describe('whose they are', () => {
  test('needs you signed in', async () => {
    expect((await read()).statusCode).toBe(401);
    expect((await save(undefined, chosen)).statusCode).toBe(401);
  });

  test('one member can neither read nor change another’s', async () => {
    const alice = await createActor('Alice');
    const bob = await createActor('Bob');
    const workspace = await createWorkspace(alice, 'Northwind');
    await addMember(alice, workspace.id, bob, 'ADMIN');

    await save(alice, chosen);
    expect((await read(bob)).json() as unknown).toEqual(NONE);
    await save(bob, { open: ['plan'], hidden: [] });
    expect((await read(alice)).json() as unknown).toEqual(chosenRead);
    // Naming her in the body changes nothing of hers.
    await request(PATH, {
      method: 'PUT',
      payload: { ...NONE, userId: alice.id },
      actor: bob,
    });
    expect((await read(alice)).json() as unknown).toEqual(chosenRead);
  });
});

describe('deleting your account', () => {
  test('forgets your groups with the rest of your settings', async () => {
    const source = await Bun.file(
      `${import.meta.dir}/../backend/api/src/routes/account-deletion.ts`,
    ).text();
    expect(source).toContain('sidebarGroups: null');
  });
});
