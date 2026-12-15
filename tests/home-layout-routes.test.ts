import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { users } from '@robis/database';
import { HOME_WIDGETS } from '@robis/shared';
import { eq } from 'drizzle-orm';
import {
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

/**
 * Your home's arrangement: kept with your account, yours alone to read and
 * change, only known cards saved, and a stored card since removed ignored.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const PATH = '/auth/me/home-layout';
/** One more save than the limit allows in a minute. */
const SAVES_PAST_LIMIT = 31;

const read = (actor?: Actor) => request(PATH, { actor });
const save = (actor: Actor | undefined, widgets: unknown) =>
  request(PATH, { method: 'PUT', payload: { widgets }, actor });

const reversed = [...HOME_WIDGETS].reverse().map((id) => ({ id, shown: id !== 'mentions' }));

describe('your arrangement', () => {
  test('is nothing until you change it, then reads back as saved', async () => {
    const alice = await createActor('Alice');
    expect((await read(alice)).json() as unknown).toEqual({ widgets: null });

    const saved = await save(alice, reversed);
    expect(saved.statusCode).toBe(200);
    expect(saved.json() as unknown).toEqual({ widgets: reversed });
    expect((await read(alice)).json() as unknown).toEqual({ widgets: reversed });
  });

  test('reset puts the usual home back', async () => {
    const alice = await createActor('Alice');
    await save(alice, reversed);
    const reset = await request(PATH, { method: 'DELETE', actor: alice });
    expect(reset.statusCode).toBe(200);
    expect(reset.json() as unknown).toEqual({ widgets: null });
    expect((await read(alice)).json() as unknown).toEqual({ widgets: null });
  });

  test('a card stored that has since been removed is ignored on reading', async () => {
    const alice = await createActor('Alice');
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(users)
      .set({
        homeLayout: [
          { id: 'retired-card', shown: true },
          { id: 'mentions', shown: false },
          { id: 'mentions', shown: true },
          'not even an entry',
        ],
      })
      .where(eq(users.id, alice.id));
    expect((await read(alice)).json() as unknown).toEqual({
      widgets: [{ id: 'mentions', shown: false }],
    });
  });
});

describe('what is accepted', () => {
  test('only known cards, each once, each shown or hidden', async () => {
    const alice = await createActor('Alice');
    const refusals = [
      [{ id: 'retired-card', shown: true }],
      [
        { id: 'mentions', shown: true },
        { id: 'mentions', shown: false },
      ],
      [{ id: 'mentions', shown: 'yes' }],
      [{ id: 'mentions' }],
      'mentions',
      [...HOME_WIDGETS, 'catch-up'].map((id) => ({ id, shown: true })),
    ];
    for (const widgets of refusals) {
      expect((await save(alice, widgets)).statusCode).toBe(400);
    }
    expect((await read(alice)).json() as unknown).toEqual({ widgets: null });
  });

  test('a short list is fine: the home places the rest', async () => {
    const alice = await createActor('Alice');
    const response = await save(alice, [{ id: 'boards', shown: true }]);
    expect(response.statusCode).toBe(200);
    expect(response.json() as unknown).toEqual({ widgets: [{ id: 'boards', shown: true }] });
  });

  test('saves are rate limited', async () => {
    const alice = await createActor('Alice');
    let last = 0;
    for (let n = 0; n < SAVES_PAST_LIMIT; n++) {
      last = (await save(alice, reversed)).statusCode;
    }
    expect(last).toBe(429);
  });
});

describe('whose it is', () => {
  test('needs you signed in', async () => {
    expect((await read()).statusCode).toBe(401);
    expect((await save(undefined, reversed)).statusCode).toBe(401);
    expect((await request(PATH, { method: 'DELETE' })).statusCode).toBe(401);
  });

  test('one member can neither read nor change another’s', async () => {
    const alice = await createActor('Alice');
    const bob = await createActor('Bob');
    const workspace = await createWorkspace(alice, 'Northwind');
    await addMember(alice, workspace.id, bob, 'ADMIN');

    await save(alice, reversed);
    // Bob, in the same workspace, sees only his own: the usual home.
    expect((await read(bob)).json() as unknown).toEqual({ widgets: null });

    // His save and his reset change his own, and leave hers as it was.
    const bobs = [{ id: 'boards', shown: false }];
    await save(bob, bobs);
    expect((await read(bob)).json() as unknown).toEqual({ widgets: bobs });
    expect((await read(alice)).json() as unknown).toEqual({ widgets: reversed });
    await request(PATH, { method: 'DELETE', actor: bob });
    expect((await read(alice)).json() as unknown).toEqual({ widgets: reversed });

    // Naming her in the body changes nothing of hers.
    await request(PATH, {
      method: 'PUT',
      payload: { widgets: [], userId: alice.id },
      actor: bob,
    });
    expect((await read(alice)).json() as unknown).toEqual({ widgets: reversed });
  });
});

describe('the yours by board card', () => {
  test('counts your open issues on each board, the most first', async () => {
    const alice = await createActor('Alice');
    const workspace = await createWorkspace(alice, 'Northwind');
    const web = await createProject(alice, workspace.id);
    const file = async (title: string, assigneeId: string | null) => {
      const response = await request(`/workspaces/${workspace.id}/projects/${web.id}/issues`, {
        method: 'POST',
        payload: { title, assigneeId },
        actor: alice,
      });
      expect(response.statusCode).toBe(201);
    };
    await file('Mine one', alice.id);
    await file('Mine two', alice.id);
    await file('Nobody’s', null);

    const body = (await request('/workspaces/overview', { actor: alice })).json();
    expect(body.assignedByBoard).toEqual([
      {
        workspaceId: workspace.id,
        workspaceName: 'Northwind',
        projectId: web.id,
        name: expect.any(String),
        key: expect.any(String),
        open: 2,
      },
    ]);
  });
});
