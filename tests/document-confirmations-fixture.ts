import { expect } from 'bun:test';
import { auditEvents, documents, notifications, textSnapshot } from '@robis/database';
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
 * A workspace for the read and confirm tests: its owner, an admin, two
 * members (Ana and Ben), a guest, an agent and a stranger with a workspace
 * of their own, and a published handbook with words in it.
 */

type Person = { userId: string; name: string; confirmedAt: string | null };

export type Round = {
  id: string;
  askedByName: string | null;
  everyone: boolean;
  dueOn: string | null;
  closedAt: string | null;
  version: string;
  me: { asked: boolean; confirmedAt: string | null };
  people: (Person & { version: string | null; forAskedText: boolean })[] | null;
  progress: { confirmed: number; total: number } | null;
  changed: boolean;
  lastRemindedAt: string | null;
};

export type Answer = { round: Round | null; canManage: boolean };

/** Put words in a document, as the editor would. */
export async function writeText(documentId: string, text: string) {
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(documents)
    .set({ snapshot: textSnapshot(text), searchText: text })
    .where(eq(documents.id, documentId));
}

export async function makeDocument(
  actor: Actor,
  ws: string,
  body: { title: string; projectId?: string; draft?: boolean },
  text = 'Be kind. Ask for help.',
) {
  const made = await request(`${ws}/documents`, { method: 'POST', actor, payload: body });
  expect(made.statusCode).toBe(201);
  const id = made.json().document.id as string;
  await writeText(id, text);
  return id;
}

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
    payload: { name: 'Policy bot', role: 'MEMBER' },
  });
  expect(made.statusCode).toBe(201);
  const agent = {
    id: made.json().agent.id as string,
    headers: { authorization: `Bearer ${made.json().token.secret}` },
  };
  const handbook = await makeDocument(owner, ws, { title: 'Staff handbook' });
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
    handbook,
  };
}

export type Office = Awaited<ReturnType<typeof office>>;

export const confirmPath = (s: { ws: string }, documentId: string, rest = '') =>
  `${s.ws}/documents/${documentId}/confirmations${rest}`;

export function ask(s: Office, actor: Actor | null, body: object, documentId = s.handbook) {
  return request(confirmPath(s, documentId), {
    method: 'POST',
    payload: body,
    ...(actor ? { actor } : { headers: s.agent.headers }),
  });
}

export function act(
  s: Office,
  actor: Actor | null,
  what: 'confirm' | 'remind' | 'close' | 'again',
  documentId = s.handbook,
  body: object = {},
) {
  return request(confirmPath(s, documentId, `/${what}`), {
    method: 'POST',
    payload: body,
    ...(actor ? { actor } : { headers: s.agent.headers }),
  });
}

export async function read(s: Office, actor: Actor, documentId = s.handbook): Promise<Answer> {
  const got = await request(confirmPath(s, documentId), { actor });
  expect(got.statusCode).toBe(200);
  return got.json() as Answer;
}

export const names = (round: Round | null) => (round?.people ?? []).map((person) => person.name);

/** The trail's entries of one kind, oldest first. */
export async function trail(eventType: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ payload: auditEvents.payload })
    .from(auditEvents)
    .where(eq(auditEvents.eventType, eventType))
    .orderBy(asc(auditEvents.createdAt));
  return rows.map((row) => JSON.parse(String(row.payload)) as Record<string, unknown>);
}

/** The read and confirm notices one person was sent, oldest first. */
export async function noticesOf(userId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ payload: notifications.payload })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.kind, 'document_confirm')))
    .orderBy(asc(notifications.createdAt));
  return rows.map((row) => JSON.parse(String(row.payload)) as Record<string, unknown>);
}
