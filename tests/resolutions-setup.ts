import { expect } from 'bun:test';
import { resolutions } from '@robis/database';
import { dayBefore, seatToday } from '@robis/shared';
import { eq } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  createActor,
  createWorkspace,
  getHarness,
  request,
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * A board for the written resolution tests: three voting seats
 * (President, Treasurer and Secretary), a seat that does not vote, an
 * admin and a member with no seat, a guest and an agent.
 */

type Seat = { id: string; name: string };
type FixedSeat = {
  seatId: string;
  seatName: string;
  holderId: string | null;
  holderName: string | null;
  answer: string | null;
  declared: boolean;
  declaredNote: string | null;
  answeredByName: string | null;
};
export type Resolution = {
  id: string;
  text: string;
  rule: string;
  state: string;
  counts: Record<string, number>;
  seats: FixedSeat[];
  yourSeats: string[];
  canWithdraw: boolean;
  decision: { id: string; key: string } | null;
  proposedBy: { id: string | null; name: string | null };
};

/** A week ago: a term from then can end yesterday when the seat is handed on today. */
const weekAgo = () => {
  let day = seatToday();
  for (let i = 0; i < 7; i += 1) day = dayBefore(day);
  return day;
};

export async function addSeat(
  ws: string,
  owner: Actor,
  name: string,
  voting: boolean,
  holder: Actor,
) {
  const made = await request(`${ws}/seats`, {
    method: 'POST',
    actor: owner,
    payload: { name, voting },
  });
  expect(made.statusCode).toBe(201);
  const seat = made.json().seat as Seat;
  const term = await request(`${ws}/seats/${seat.id}/terms`, {
    method: 'POST',
    actor: owner,
    payload: { userId: holder.id, startsOn: weekAgo() },
  });
  expect(term.statusCode).toBe(201);
  return seat;
}

export async function board() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  await turnOnOrganizationMode(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const people: Actor[] = [];
  // One at a time: sign-ups are rate limited.
  for (const name of ['Ana', 'Ben', 'Cy', 'Dee', 'Eve', 'Adm', 'Guest']) {
    people.push(await createActor(name));
  }
  const [ana, ben, cy, dee, eve, adm, guest] = people;
  for (const member of [ana!, ben!, cy!, dee!, eve!]) {
    await addMember(owner, workspace.id, member, 'MEMBER');
  }
  await addMember(owner, workspace.id, adm!, 'ADMIN');
  await addMember(owner, workspace.id, guest!, 'GUEST');
  const president = await addSeat(ws, owner, 'President', true, ana!);
  const treasurer = await addSeat(ws, owner, 'Treasurer', true, ben!);
  const secretary = await addSeat(ws, owner, 'Secretary', true, cy!);
  await addSeat(ws, owner, 'Archivist', false, dee!);
  const agentMade = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Minutes bot', role: 'MEMBER' },
  });
  expect(agentMade.statusCode).toBe(201);
  const agent = { authorization: `Bearer ${agentMade.json().token.secret}` };
  return {
    workspaceId: workspace.id,
    ws,
    owner,
    ana: ana!,
    ben: ben!,
    cy: cy!,
    dee: dee!,
    eve: eve!,
    adm: adm!,
    guest: guest!,
    agent,
    seats: { president, treasurer, secretary },
  };
}

export type Trust = Awaited<ReturnType<typeof board>>;

const HOUR = 3_600_000;

/** A closing time some days ahead. */
export const daysAhead = (days: number) => new Date(Date.now() + days * 24 * HOUR).toISOString();

export function propose(
  s: Trust,
  actor: Actor | { authorization: string },
  body: Partial<{ text: string; note: string; rule: string; closesAt: string }> = {},
) {
  return request(`${s.ws}/resolutions`, {
    method: 'POST',
    ...('authorization' in actor ? { headers: actor } : { actor }),
    payload: { text: 'Approve the 2027 budget', rule: 'majority', closesAt: daysAhead(7), ...body },
  });
}

export async function proposed(s: Trust, actor: Actor, body: Parameters<typeof propose>[2] = {}) {
  const made = await propose(s, actor, body);
  expect(made.statusCode).toBe(201);
  return made.json().resolution as Resolution;
}

export function answer(s: Trust, id: string, actor: Actor, body: Record<string, unknown>) {
  return request(`${s.ws}/resolutions/${id}/answers`, { method: 'POST', actor, payload: body });
}

export async function answered(s: Trust, id: string, actor: Actor, body: Record<string, unknown>) {
  const done = await answer(s, id, actor, body);
  if (done.statusCode !== 200)
    throw new Error(`Expected 200, got ${done.statusCode}: ${done.body}`);
  return done.json().resolution as Resolution;
}

export async function read(s: Trust, id: string, actor: Actor) {
  const got = await request(`${s.ws}/resolutions/${id}`, { actor });
  expect(got.statusCode).toBe(200);
  return got.json().resolution as Resolution;
}

/** Move a resolution's closing time into the past, as if the days had gone by. */
export async function closingPassed(id: string) {
  const { db } = await getHarness();
  await db
    .update(resolutions)
    .set({ closesAt: new Date(Date.now() - 60_000) })
    .where(eq(resolutions.id, id));
}

export const seatOf = (r: Resolution, seatId: string) => r.seats.find((s) => s.seatId === seatId)!;
