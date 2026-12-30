import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, serviceHoursGoals } from '@robis/database';
import { and, asc, eq } from 'drizzle-orm';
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
 * The service hours goal (organization mode): the approved hours each
 * member is asked to reach in a term. Owners and admins set and clear it;
 * every member who reads the record reads it; guests, agents, strangers
 * and other workspaces neither set nor see it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const RANGE = 'from=2026-09-01&to=2026-12-20';

/** A service club: an owner, an admin, a member, a guest and a stranger. */
async function club() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Key Club');
  await turnOnOrganizationMode(owner, workspace.id);
  const people: Actor[] = [];
  // One at a time: sign-ups at once would meet the sign-up rate limit.
  for (const name of ['Ada', 'Sam', 'Gus', 'Stranger']) people.push(await createActor(name));
  const [ada, sam, guest, stranger] = people;
  await addMember(owner, workspace.id, ada!, 'ADMIN');
  await addMember(owner, workspace.id, sam!, 'MEMBER');
  await addMember(owner, workspace.id, guest!, 'GUEST');
  return {
    owner,
    ada: ada!,
    sam: sam!,
    guest: guest!,
    stranger: stranger!,
    workspace,
    ws: `/workspaces/${workspace.id}`,
  };
}

/** Set (or with null, clear) the goal as this person. */
const putGoal = (ws: string, actor: Actor, hours: unknown) =>
  request(`${ws}/service-hours-goal`, { method: 'PUT', actor, payload: { hours } });

/** The goal as this person reads it on the record. */
async function goalRead(ws: string, actor: Actor) {
  const read = await request(`${ws}/service-hours?${RANGE}`, { actor });
  expect(read.statusCode).toBe(200);
  return read.json().goal as number | null;
}

/** The goal events in the workspace's trail, oldest first. */
async function goalEvents(workspaceId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ payload: auditEvents.payload, actorId: auditEvents.actorId })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.workspaceId, workspaceId),
        eq(auditEvents.eventType, 'workspace.service_hours_goal_set'),
      ),
    )
    .orderBy(asc(auditEvents.seq));
  return rows.map((row) => ({ actorId: row.actorId, payload: JSON.parse(row.payload) }));
}

async function agentOf(ws: string, owner: Actor) {
  const made = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Hours bot', role: 'MEMBER' },
  });
  expect(made.statusCode).toBe(201);
  return { authorization: `Bearer ${made.json().token.secret}` };
}

describe('the service hours goal', () => {
  test('none is set at first, for a keeper or a member', async () => {
    const { ws, owner, sam } = await club();
    expect(await goalRead(ws, owner)).toBeNull();
    expect(await goalRead(ws, sam)).toBeNull();
  });

  test('an owner sets it, a member reads it on the record, and the trail says who', async () => {
    const { ws, owner, sam, workspace } = await club();
    const set = await putGoal(ws, owner, 20);
    expect(set.statusCode).toBe(200);
    expect(set.json().hours).toBe(20);
    expect(await goalRead(ws, owner)).toBe(20);
    expect(await goalRead(ws, sam)).toBe(20);
    expect(await goalEvents(workspace.id)).toEqual([{ actorId: owner.id, payload: { hours: 20 } }]);
  });

  test('an admin changes and clears it; each change is one event, a repeat none', async () => {
    const { ws, owner, ada, sam, workspace } = await club();
    await putGoal(ws, owner, 20);
    expect((await putGoal(ws, ada, 30)).statusCode).toBe(200);
    expect((await putGoal(ws, ada, 30)).statusCode).toBe(200);
    expect(await goalRead(ws, sam)).toBe(30);
    const cleared = await putGoal(ws, ada, null);
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json().hours).toBeNull();
    expect((await putGoal(ws, ada, null)).statusCode).toBe(200);
    expect(await goalRead(ws, sam)).toBeNull();
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select()
      .from(serviceHoursGoals)
      .where(eq(serviceHoursGoals.workspaceId, workspace.id));
    expect(rows).toEqual([]);
    expect(await goalEvents(workspace.id)).toEqual([
      { actorId: owner.id, payload: { hours: 20 } },
      { actorId: ada.id, payload: { hours: 30 } },
      { actorId: ada.id, payload: { hours: null } },
    ]);
  });

  test('the edges, 1 and 500, are taken', async () => {
    const { ws, owner } = await club();
    expect((await putGoal(ws, owner, 1)).statusCode).toBe(200);
    expect(await goalRead(ws, owner)).toBe(1);
    expect((await putGoal(ws, owner, 500)).statusCode).toBe(200);
    expect(await goalRead(ws, owner)).toBe(500);
  });

  test('anything but a whole number from 1 to 500, or null, is refused and changes nothing', async () => {
    const { ws, owner, workspace } = await club();
    await putGoal(ws, owner, 20);
    for (const value of [0, 501, 12.5, -5, '20', 'twenty', true]) {
      const refused = await putGoal(ws, owner, value);
      expect({ value, status: refused.statusCode }).toEqual({ value, status: 400 });
    }
    const missing = await request(`${ws}/service-hours-goal`, {
      method: 'PUT',
      actor: owner,
      payload: {},
    });
    expect(missing.statusCode).toBe(400);
    expect(await goalRead(ws, owner)).toBe(20);
    expect(await goalEvents(workspace.id)).toHaveLength(1);
  });

  test('a member, a guest and an agent are refused; a stranger finds nothing', async () => {
    const { ws, owner, sam, guest, stranger, workspace } = await club();
    expect((await putGoal(ws, sam, 20)).statusCode).toBe(403);
    expect((await putGoal(ws, guest, 20)).statusCode).toBe(403);
    const asAgent = await request(`${ws}/service-hours-goal`, {
      method: 'PUT',
      headers: await agentOf(ws, owner),
      payload: { hours: 20 },
    });
    expect(asAgent.statusCode).toBe(403);
    expect((await putGoal(ws, stranger, 20)).statusCode).toBe(404);
    expect(await goalRead(ws, owner)).toBeNull();
    expect(await goalEvents(workspace.id)).toEqual([]);
  });

  test('organization mode off answers 404, and on again the goal is still there', async () => {
    const { ws, owner, workspace } = await club();
    await putGoal(ws, owner, 20);
    await request(`${ws}/organization`, { method: 'PUT', actor: owner, payload: { on: false } });
    expect((await putGoal(ws, owner, 30)).statusCode).toBe(404);
    expect((await putGoal(ws, owner, null)).statusCode).toBe(404);
    await turnOnOrganizationMode(owner, workspace.id);
    expect(await goalRead(ws, owner)).toBe(20);
  });

  test('one workspace’s goal is never another’s', async () => {
    const { ws, owner } = await club();
    const other = await createWorkspace(owner, 'Chess Club');
    await turnOnOrganizationMode(owner, other.id);
    await putGoal(ws, owner, 20);
    expect(await goalRead(`/workspaces/${other.id}`, owner)).toBeNull();
    await putGoal(`/workspaces/${other.id}`, owner, 40);
    expect(await goalRead(ws, owner)).toBe(20);
  });
});
