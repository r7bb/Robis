import { expect } from 'bun:test';
import { notifications } from '@robis/database';
import { seatToday } from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  createActor,
  createWorkspace,
  getHarness,
  request,
  turnOnOrganizationMode,
} from './harness.ts';
import { addSeat } from './resolutions-setup.ts';

/**
 * A board for the register of delegated authority tests: an owner, an
 * admin, two members (Ana and Ben), a guest and an agent, with
 * organization mode on and Ana holding the Treasurer seat from a week ago.
 */

type DelegationBody = {
  id: string;
  what: string;
  limit: string | null;
  mayPassOn: boolean;
  holder: {
    kind: 'seat' | 'person';
    seatId: string | null;
    seatName: string | null;
    userId: string | null;
    name: string | null;
    state: 'held' | 'vacant' | 'left';
  };
  decision: { id: string; key: string; title: string } | null;
  sourceText: string | null;
  startsOn: string;
  endsOn: string | null;
  reviewOn: string;
  endedOn: string | null;
  standing: 'in_force' | 'not_started' | 'ended';
  reviewDue: boolean;
};

const DAY_MS = 86_400_000;

/** The day `days` from `day`, either way. */
export const daysFrom = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

export const today = () => seatToday();

export async function board({ organization = true, name = 'Harbour Trust' } = {}) {
  const owner = await createActor('Olive Owner');
  const admin = await createActor('Adam Admin');
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  const guest = await createActor('Gus Guest');
  const workspace = await createWorkspace(owner, name);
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
  const agent = {
    id: agentMade.json().agent.id as string,
    headers: { authorization: `Bearer ${agentMade.json().token.secret}` },
  };
  const treasurer = organization ? await addSeat(ws, owner, 'Treasurer', true, ana) : null;
  return { ws, workspace, owner, admin, ana, ben, guest, agent, treasurer };
}

export type Board = Awaited<ReturnType<typeof board>>;

/** A delegation's body with the days filled in from today, as the form sends it. */
function body(fields: Record<string, unknown>) {
  const day = today();
  return { startsOn: day, reviewOn: daysFrom(day, 365), ...fields };
}

export const create = (s: Board, actor: Actor, fields: Record<string, unknown>) =>
  request(`${s.ws}/delegations`, { method: 'POST', actor, payload: body(fields) });

export async function created(s: Board, actor: Actor, fields: Record<string, unknown>) {
  const made = await create(s, actor, fields);
  expect(made.statusCode).toBe(201);
  return made.json().delegation as DelegationBody;
}

export async function register(s: Board, actor: Actor) {
  const read = await request(`${s.ws}/delegations`, { actor });
  expect(read.statusCode).toBe(200);
  return read.json() as { delegations: DelegationBody[]; today: string; canManage: boolean };
}

export async function oneOf(s: Board, actor: Actor, id: string) {
  const found = (await register(s, actor)).delegations.find((d) => d.id === id);
  if (!found) throw new Error(`delegation ${id} is not in the register`);
  return found;
}

/** A decision in the workspace's record, decided or not. */
export async function decision(s: Board, actor: Actor, title: string) {
  const made = await request(`${s.ws}/decisions`, {
    method: 'POST',
    actor,
    payload: { title, statement: `${title}, in full` },
  });
  expect(made.statusCode).toBe(201);
  return made.json().decision as { id: string; key: string };
}

/** The delegation notices someone has, oldest first. */
export async function noticesOf(userId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ payload: notifications.payload, actorId: notifications.actorId })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.kind, 'delegation')))
    .orderBy(asc(notifications.createdAt));
  return rows.map(
    (row): Record<string, unknown> => ({
      actorId: row.actorId,
      ...(JSON.parse(String(row.payload)) as Record<string, unknown>),
    }),
  );
}
