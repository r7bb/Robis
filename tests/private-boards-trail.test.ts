import { afterAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { decisionFollows, documents } from '@robis/database';
import { shiftDay } from '@robis/shared';
import { eq } from 'drizzle-orm';
import { type Actor, closeHarness, getHarness, request, resetDatabase } from './harness.ts';
import { privateBoardWorld, type World } from './private-board-fixture.ts';

/**
 * What a private board leaves in the trail when its things are deleted:
 * each entry keeps the board it was about, so a deleted document, saved
 * view or cycle stays its people's to read and no one else's. Also: a
 * board made private takes its decisions' followers who are not on it
 * with it, and a draft published under another board's document is refused.
 */

setDefaultTimeout(60_000);
beforeEach(resetDatabase);
afterAll(closeHarness);

const today = () => new Date().toISOString().slice(0, 10);

const ws = (world: World) => `/workspaces/${world.workspace.id}`;

async function made(world: World, actor: Actor, path: string, payload: object) {
  const response = await request(`${ws(world)}${path}`, { method: 'POST', actor, payload });
  expect([path, response.statusCode]).toEqual([path, 201]);
  return response.json();
}

async function gone(world: World, path: string) {
  const response = await request(`${ws(world)}${path}`, {
    method: 'DELETE',
    actor: world.owner,
  });
  expect([path, response.statusCode]).toEqual([path, 204]);
}

const read = async (world: World, path: string, actor: Actor) => {
  const response = await request(`${ws(world)}${path}`, { actor });
  expect(response.statusCode).toBe(200);
  return response.body;
};

describe('a private board’s deleted things in the trail', () => {
  test('stay with its people and out of everyone else’s sight', async () => {
    const world = await privateBoardWorld();
    const notes = await made(world, world.owner, '/documents', {
      title: 'Halcyon minutes',
      projectId: world.board.id,
    });
    await gone(world, `/documents/${notes.document.id}`);
    const view = await made(world, world.owner, `/projects/${world.board.id}/views`, {
      name: 'Quietude view',
      filter: { priority: 'URGENT' },
    });
    await gone(world, `/views/${view.view.id}`);
    const cycle = await made(world, world.owner, `/projects/${world.board.id}/cycles`, {
      name: 'Hushed sprint',
      startsOn: today(),
      endsOn: shiftDay(today(), 6),
    });
    await gone(world, `/cycles/${cycle.cycle.id}`);

    const trail = await read(world, '/audit/events', world.owner);
    for (const name of ['Halcyon minutes', 'Quietude view', 'Hushed sprint']) {
      expect([name, trail.includes(name)]).toEqual([name, true]);
    }
    expect(await read(world, '/activity', world.owner)).toContain('Halcyon minutes');

    for (const path of ['/audit/events', '/activity']) {
      const outside = await read(world, path, world.outsiders.admin);
      for (const name of ['Halcyon minutes', 'Quietude view', 'Hushed sprint']) {
        expect([path, name, outside.includes(name)]).toEqual([path, name, false]);
      }
    }
  });
});

describe('a workspace-level thing deleted where a board is private', () => {
  test('stays in everyone’s trail, as it is about no board', async () => {
    const world = await privateBoardWorld();
    const notes = await made(world, world.owner, '/documents', { title: 'Commonplace notes' });
    await gone(world, `/documents/${notes.document.id}`);
    for (const path of ['/audit/events', '/activity']) {
      expect(await read(world, path, world.outsiders.admin)).toContain('Commonplace notes');
    }
  });
});

describe('following a board’s decisions', () => {
  test('ends for whoever is not on it when it goes private, or is taken off', async () => {
    const world = await privateBoardWorld();
    const { member } = world.outsiders;
    const { insider } = world.insiders;
    const { ownerDb } = await getHarness();
    const decided = await made(world, world.owner, '/decisions', {
      title: 'Open call',
      statement: 'We decide in the open',
      projectId: world.open.id,
    });
    const decisionId = decided.decision.id as string;
    for (const person of [member, insider]) {
      const followed = await request(`${ws(world)}/decisions/${decisionId}/follow`, {
        method: 'PUT',
        actor: person,
        payload: { following: true },
      });
      expect(followed.statusCode).toBe(200);
    }
    const followers = async () =>
      (
        await ownerDb
          .select({ userId: decisionFollows.userId })
          .from(decisionFollows)
          .where(eq(decisionFollows.decisionId, decisionId))
      ).map((row) => row.userId);

    const closed = await request(`${ws(world)}/projects/${world.open.id}/privacy`, {
      method: 'PUT',
      actor: world.owner,
      payload: { private: true, keep: [insider.id] },
    });
    expect(closed.statusCode).toBe(200);
    expect(await followers()).not.toContain(member.id);
    expect(await followers()).toContain(insider.id);

    const removed = await request(`${ws(world)}/projects/${world.open.id}/people/${insider.id}`, {
      method: 'DELETE',
      actor: world.owner,
    });
    expect(removed.statusCode).toBe(200);
    expect(await followers()).not.toContain(insider.id);
  });
});

describe('publishing a draft', () => {
  test('under another board’s document is refused, as making or moving it would be', async () => {
    const world = await privateBoardWorld();
    const { ownerDb } = await getHarness();
    const parent = await made(world, world.owner, '/documents', {
      title: 'Open parent',
      projectId: world.open.id,
    });
    const draft = await made(world, world.owner, '/documents', {
      title: 'Hush draft',
      projectId: world.board.id,
      draft: true,
    });
    // Placed there behind the checks' back, as an older row could be.
    await ownerDb
      .update(documents)
      .set({ parentId: parent.document.id })
      .where(eq(documents.id, draft.document.id));

    const published = await request(`${ws(world)}/documents/${draft.document.id}/publish`, {
      method: 'POST',
      actor: world.owner,
    });
    expect(published.statusCode).toBe(400);
    expect(published.json().error).toBe('board_mismatch');
    const [still] = await ownerDb
      .select({ draft: documents.draft, projectId: documents.projectId })
      .from(documents)
      .where(eq(documents.id, draft.document.id));
    expect(still).toEqual({ draft: true, projectId: world.board.id });
  });
});
