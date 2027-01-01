import { expect } from 'bun:test';
import { dayBefore, seatToday } from '@robis/shared';
import {
  type Actor,
  addMember,
  createActor,
  createWorkspace,
  request,
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * A board for the proxy tests: three voting seats (President Ana,
 * Treasurer Ben, Secretary Cy), a seat that does not vote (Archivist
 * Dee), the meeting's organiser with no seat, the owner, a guest, an agent
 * and a stranger, and a meeting an hour ahead. Proxies start turned off.
 * Terms start a week ago, so a meeting moved to have begun earlier today
 * still falls inside them just after midnight.
 */

/** A week ago, in the seat calendar. */
function weekAgo() {
  let day = seatToday();
  for (let i = 0; i < 7; i += 1) day = dayBefore(day);
  return day;
}

const HOUR = 3_600_000;

type ProxySeat = {
  seatId: string;
  seatName: string;
  proxy: { userId: string; name: string };
  inUse: boolean;
  locked: boolean;
  yours: boolean;
  instructions: string | null;
};

export type ProxyBoard = {
  motions: {
    id: string;
    state: string;
    rollCall: { seatId: string; vote: string }[] | null;
    votedCount: number | null;
    yourSeatsVoted: string[];
    result: {
      adopted: boolean;
      totals: { yes: number; no: number; abstain: number } | null;
    } | null;
  }[];
  quorum: { present: number; votingSeats: number; met: boolean };
  proxies: {
    allowed: boolean;
    open: boolean;
    seats: ProxySeat[];
    appointable: { id: string; name: string }[];
    choices: { userId: string; name: string }[];
    voteFor: { seatId: string; seatName: string; inUse: boolean }[];
  };
  you: { chair: boolean; seats: { id: string; name: string }[]; present: boolean };
};

type Response = Awaited<ReturnType<typeof request>>;

async function addSeat(ws: string, owner: Actor, name: string, voting: boolean, holder: Actor) {
  const made = await request(`${ws}/seats`, {
    method: 'POST',
    actor: owner,
    payload: { name, voting },
  });
  expect(made.statusCode).toBe(201);
  const seat = made.json().seat as { id: string; name: string };
  const term = await request(`${ws}/seats/${seat.id}/terms`, {
    method: 'POST',
    actor: owner,
    payload: { userId: holder.id, startsOn: weekAgo() },
  });
  expect(term.statusCode).toBe(201);
  return { ...seat, termId: (term.json().term as { id: string }).id };
}

/** A meeting the organiser calls, `hours` ahead. */
export async function meetingIn(ws: string, organiser: Actor, title: string, hours = 1) {
  const made = await request(`${ws}/meetings`, {
    method: 'POST',
    actor: organiser,
    payload: { title, startsAt: new Date(Date.now() + hours * HOUR) },
  });
  expect(made.statusCode).toBe(201);
  const id = made.json().meeting.id as string;
  return { id, mtg: `${ws}/meetings/${id}` };
}

export async function trust(name = 'Harbour Trust') {
  const owner = await createActor('Olive Owner');
  const workspace = await createWorkspace(owner, name);
  await turnOnOrganizationMode(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const people: Actor[] = [];
  for (const who of ['Organiser', 'Ana', 'Ben', 'Cy', 'Dee', 'Guest', 'Stranger']) {
    people.push(await createActor(who));
  }
  const [organiser, ana, ben, cy, dee, guest, stranger] = people;
  for (const member of [organiser!, ana!, ben!, cy!, dee!]) {
    await addMember(owner, workspace.id, member, 'MEMBER');
  }
  await addMember(owner, workspace.id, guest!, 'GUEST');
  const president = await addSeat(ws, owner, 'President', true, ana!);
  const treasurer = await addSeat(ws, owner, 'Treasurer', true, ben!);
  const secretary = await addSeat(ws, owner, 'Secretary', true, cy!);
  const archivist = await addSeat(ws, owner, 'Archivist', false, dee!);
  const agentMade = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Minutes bot', role: 'MEMBER' },
  });
  expect(agentMade.statusCode).toBe(201);
  const agent = { authorization: `Bearer ${agentMade.json().token.secret}` };
  const meeting = await meetingIn(ws, organiser!, 'Board, 14 January');
  return {
    workspace,
    ws,
    mtg: meeting.mtg,
    meetingId: meeting.id,
    owner,
    chair: organiser!,
    ana: ana!,
    ben: ben!,
    cy: cy!,
    dee: dee!,
    guest: guest!,
    stranger: stranger!,
    agent,
    seats: { president, treasurer, secretary, archivist },
  };
}

export type Trust = Awaited<ReturnType<typeof trust>>;

export const call = (
  url: string,
  actor: Actor,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' = 'POST',
  payload: object = {},
) =>
  request(url, { method, actor, ...(method === 'GET' || method === 'DELETE' ? {} : { payload }) });

export async function ok(response: Response, status = 200): Promise<ProxyBoard> {
  if (response.statusCode !== status) {
    throw new Error(`Expected ${status}, got ${response.statusCode}: ${response.body}`);
  }
  return response.json() as ProxyBoard;
}

/** The refusal's status and code. */
export const refused = (response: Response) => [response.statusCode, response.json().error];

export async function allowProxies(s: Trust, allow = true) {
  const set = await call(`${s.ws}/organization/proxies`, s.owner, 'PUT', { allow });
  expect(set.statusCode).toBe(200);
  const body: unknown = set.json();
  expect(body).toEqual({ allowProxies: allow });
}

export const appoint = (s: Trust, holder: Actor, proxy: Actor, extra: object = {}, mtg = s.mtg) =>
  call(`${mtg}/proxies`, holder, 'POST', { proxyUserId: proxy.id, ...extra });

export async function present(s: Trust, people: Actor[], mtg = s.mtg) {
  for (const person of people) {
    await ok(await call(`${mtg}/attendance`, s.chair, 'PUT', { userId: person.id, present: true }));
  }
}

export const read = async (s: Trust, actor: Actor, mtg = s.mtg) =>
  ok(await call(`${mtg}/motions`, actor, 'GET'));

/** A motion moved by Ana, seconded by Cy, in debate. */
export async function inDebate(s: Trust, text: string) {
  const moved = await ok(await call(`${s.mtg}/motions`, s.ana, 'POST', { text }), 201);
  const id = moved.motions.at(-1)!.id;
  await ok(await call(`${s.ws}/motions/${id}/second`, s.cy));
  await ok(await call(`${s.ws}/motions/${id}/debate`, s.chair));
  return id;
}

export const byProxy = (s: Trust, motionId: string, actor: Actor, seatId: string, vote: string) =>
  call(`${s.ws}/motions/${motionId}/proxy-votes`, actor, 'POST', { seatId, vote });

export const ownVote = (s: Trust, motionId: string, actor: Actor, vote: string) =>
  call(`${s.ws}/motions/${motionId}/votes`, actor, 'POST', { vote });
