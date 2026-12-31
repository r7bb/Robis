import { expect } from 'bun:test';
import { notifications } from '@robis/database';
import { and, asc, eq } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  createActor,
  createWorkspace,
  getHarness,
  request,
} from './harness.ts';

/**
 * A workspace for the risk register tests: its owner, an admin, two
 * members (Ana and Ben), a guest, an agent, and a stranger with a
 * workspace of their own.
 */

export type RiskBody = {
  id: string;
  number: number;
  key: string;
  title: string;
  likelihood: number;
  impact: number;
  score: number;
  ownerId: string | null;
  ownerName: string | null;
  mitigation: string | null;
  status: string;
  reviewOn: string | null;
  closedAt: string | null;
};

export async function office() {
  const owner = await createActor('Olive Owner');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  const ws = `/workspaces/${workspace.id}`;
  const admin = await createActor('Adam Admin');
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  const guest = await createActor('Gus Guest');
  const stranger = await createActor('Stranger');
  await addMember(owner, workspace.id, admin, 'ADMIN');
  await addMember(owner, workspace.id, ana, 'MEMBER');
  await addMember(owner, workspace.id, ben, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const elsewhere = await createWorkspace(stranger, 'Elsewhere');
  const made = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Risk bot', role: 'MEMBER' },
  });
  expect(made.statusCode).toBe(201);
  const agent = {
    id: made.json().agent.id as string,
    headers: { authorization: `Bearer ${made.json().token.secret}` },
  };
  return {
    workspaceId: workspace.id,
    ws,
    owner,
    admin,
    ana,
    ben,
    guest,
    stranger,
    elsewhere: `/workspaces/${elsewhere.id}`,
    agent,
  };
}

export type Office = Awaited<ReturnType<typeof office>>;

/** As a person, or as the agent when `actor` is null. */
const as = (s: Office, actor: Actor | null) => (actor ? { actor } : { headers: s.agent.headers });

export function addRisk(s: Office, actor: Actor | null, body: object, ws = s.ws) {
  return request(`${ws}/risks`, { method: 'POST', payload: body, ...as(s, actor) });
}

export function changeRisk(s: Office, actor: Actor | null, riskId: string, body: object) {
  return request(`${s.ws}/risks/${riskId}`, { method: 'PATCH', payload: body, ...as(s, actor) });
}

/** Add a risk that must be added, and give it back. */
export async function added(s: Office, actor: Actor, body: object, ws = s.ws): Promise<RiskBody> {
  const made = await addRisk(s, actor, body, ws);
  expect(made.statusCode).toBe(201);
  return made.json().risk as RiskBody;
}

export async function register(s: Office, actor: Actor, query = ''): Promise<RiskBody[]> {
  const got = await request(`${s.ws}/risks${query}`, { actor });
  expect(got.statusCode).toBe(200);
  return got.json().risks as RiskBody[];
}

/** The risk notices one person was sent, oldest first. */
export async function noticesOf(userId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ payload: notifications.payload, actorId: notifications.actorId })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.kind, 'risk')))
    .orderBy(asc(notifications.createdAt));
  return rows.map(
    (row): Record<string, unknown> => ({
      actorId: row.actorId,
      ...(JSON.parse(String(row.payload)) as Record<string, unknown>),
    }),
  );
}
