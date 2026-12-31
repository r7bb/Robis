import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, documents, workspaceMembers } from '@robis/database';
import { and, eq } from 'drizzle-orm';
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
 * Review dates for documents: anyone who may rename a document sets how
 * often it is read again and marks it reviewed; a guest only reads them.
 * A draft has none, and stopping a cycle keeps who last reviewed it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Shown = {
  id: string;
  reviewMonths: number | null;
  reviewFrom: string | null;
  reviewedAt: string | null;
  reviewedByName?: string | null;
  updatedAt: string;
};

async function setUp() {
  const owner = await createActor('Owner');
  const member = await createActor('Mira Member');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  const made = await request(`${ws}/documents`, {
    method: 'POST',
    actor: owner,
    payload: { title: 'Safeguarding policy' },
  });
  expect(made.statusCode).toBe(201);
  return { owner, member, guest, workspace, ws, doc: made.json().document as Shown };
}

const setCycle = (actor: Actor, ws: string, id: string, everyMonths: number | null) =>
  request(`${ws}/documents/${id}/review`, { method: 'PUT', actor, payload: { everyMonths } });
const markReviewed = (actor: Actor, ws: string, id: string) =>
  request(`${ws}/documents/${id}/reviewed`, { method: 'POST', actor, payload: {} });
const read = async (actor: Actor, ws: string, id: string) =>
  (await request(`${ws}/documents/${id}`, { actor })).json().document as Shown;

describe('setting a review cycle', () => {
  test('a member sets it, and every document read carries it', async () => {
    const { member, guest, ws, doc } = await setUp();
    const set = await setCycle(member, ws, doc.id, 6);
    expect(set.statusCode).toBe(200);
    const shown = set.json().document as Shown;
    expect(shown.reviewMonths).toBe(6);
    expect(shown.reviewFrom).not.toBeNull();
    expect(shown.reviewedAt).toBeNull();
    // Not a change to what it says.
    expect(shown.updatedAt).toBe(doc.updatedAt);

    const listed = (await request(`${ws}/documents`, { actor: guest })).json().documents as Shown[];
    expect(listed.find((d) => d.id === doc.id)?.reviewMonths).toBe(6);
  });

  test('changing the months keeps the start; stopping clears it', async () => {
    const { owner, ws, doc } = await setUp();
    const first = (await setCycle(owner, ws, doc.id, 12)).json().document as Shown;
    const changed = (await setCycle(owner, ws, doc.id, 3)).json().document as Shown;
    expect(changed.reviewMonths).toBe(3);
    expect(changed.reviewFrom).toBe(first.reviewFrom);

    const stopped = (await setCycle(owner, ws, doc.id, null)).json().document as Shown;
    expect(stopped.reviewMonths).toBeNull();
    expect(stopped.reviewFrom).toBeNull();
  });

  test.each([0, 25, 1.5])('refuses %p months', async (months) => {
    const { owner, ws, doc } = await setUp();
    expect((await setCycle(owner, ws, doc.id, months)).statusCode).toBe(400);
  });

  test('a guest may not set it or mark it reviewed', async () => {
    const { owner, guest, ws, doc } = await setUp();
    expect((await setCycle(guest, ws, doc.id, 6)).statusCode).toBe(403);
    await setCycle(owner, ws, doc.id, 6);
    expect((await markReviewed(guest, ws, doc.id)).statusCode).toBe(403);
  });

  test('a draft has no review', async () => {
    const { member, ws } = await setUp();
    const draft = (
      await request(`${ws}/documents`, {
        method: 'POST',
        actor: member,
        payload: { title: 'Not yet', draft: true },
      })
    ).json().document as Shown;
    const refused = await setCycle(member, ws, draft.id, 6);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('draft_not_reviewed');
  });

  test('another workspace’s document is not found', async () => {
    const { doc } = await setUp();
    const stranger = await createActor('Stranger');
    const own = await createWorkspace(stranger, 'Elsewhere');
    const res = await setCycle(stranger, `/workspaces/${own.id}`, doc.id, 6);
    expect(res.statusCode).toBe(404);
  });
});

describe('marking it reviewed', () => {
  test('needs a cycle', async () => {
    const { owner, ws, doc } = await setUp();
    const refused = await markReviewed(owner, ws, doc.id);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('no_review_cycle');
  });

  test('records who and when, starts the next cycle, and is in the audit log', async () => {
    const { workspace, member, guest, ws, doc } = await setUp();
    const { ownerDb } = await getHarness();
    await setCycle(member, ws, doc.id, 6);
    // As if the cycle had been set a year ago.
    const yearAgo = new Date(Date.now() - 365 * 24 * 3600 * 1000);
    await ownerDb.update(documents).set({ reviewFrom: yearAgo }).where(eq(documents.id, doc.id));

    const done = await markReviewed(member, ws, doc.id);
    expect(done.statusCode).toBe(200);
    const shown = done.json().document as Shown;
    expect(shown.reviewedAt).not.toBeNull();
    expect(shown.reviewFrom).toBe(shown.reviewedAt);
    expect(new Date(shown.reviewFrom ?? 0).getTime()).toBeGreaterThan(yearAgo.getTime());

    expect((await read(guest, ws, doc.id)).reviewedByName).toBe('Mira Member');

    const events = await ownerDb
      .select({ eventType: auditEvents.eventType })
      .from(auditEvents)
      .where(and(eq(auditEvents.workspaceId, workspace.id), eq(auditEvents.entityId, doc.id)));
    const types = events.map((e) => e.eventType);
    expect(types).toContain('document.review_set');
    expect(types).toContain('document.reviewed');
  });

  test('stopping keeps who last reviewed it; a reviewer emptied by account deletion shows no name', async () => {
    const { owner, member, ws, doc } = await setUp();
    await setCycle(owner, ws, doc.id, 12);
    await markReviewed(member, ws, doc.id);
    const stopped = (await setCycle(owner, ws, doc.id, null)).json().document as Shown;
    expect(stopped.reviewedAt).not.toBeNull();

    const { ownerDb } = await getHarness();
    await ownerDb.update(documents).set({ reviewedBy: null }).where(eq(documents.id, doc.id));
    expect((await read(owner, ws, doc.id)).reviewedByName).toBeNull();
  });
});

describe('documents to review on Your day', () => {
  const DAY_MS = 24 * 3600 * 1000;
  const today = () => new Date().toISOString().slice(0, 10);
  const mine = async (actor: Actor) => {
    const res = await request(`/me/document-reviews?on=${today()}`, { actor });
    expect(res.statusCode).toBe(200);
    return res.json().documents as { id: string; title: string; workspaceName: string }[];
  };
  /** Start a cycle of `months` as if it had begun `daysAgo` days ago. */
  async function cycle(actor: Actor, ws: string, id: string, months: number, daysAgo: number) {
    expect((await setCycle(actor, ws, id, months)).statusCode).toBe(200);
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(documents)
      .set({ reviewFrom: new Date(Date.now() - daysAgo * DAY_MS) })
      .where(eq(documents.id, id));
  }

  test('lists what you started that is due or coming up, soonest first, and no more', async () => {
    const { owner, ws, doc } = await setUp();
    const start = async (title: string) =>
      (
        await request(`${ws}/documents`, { method: 'POST', actor: owner, payload: { title } })
      ).json().document as Shown;
    const soon = await start('Expenses policy');
    const later = await start('Handbook');
    await cycle(owner, ws, doc.id, 1, 40); // overdue by about ten days
    await cycle(owner, ws, soon.id, 1, 25); // due in about a week
    await cycle(owner, ws, later.id, 12, 10); // most of a year away

    const listed = await mine(owner);
    expect(listed.map((d) => d.title)).toEqual(['Safeguarding policy', 'Expenses policy']);
    expect(listed[0]?.workspaceName).toBe('Harbour Trust');
  });

  test('lists a document owned by a seat you hold, not someone else’s', async () => {
    const { owner, member, ws } = await setUp();
    expect(
      (await request(`${ws}/organization`, { method: 'PUT', actor: owner, payload: { on: true } }))
        .statusCode,
    ).toBe(200);
    const made = await request(`${ws}/seats`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Secretary' },
    });
    expect(made.statusCode).toBe(201);
    const seat = made.json().seat as { id: string; binderDocumentId: string };
    expect(
      (
        await request(`${ws}/seats/${seat.id}/terms`, {
          method: 'POST',
          actor: owner,
          payload: { userId: member.id },
        })
      ).statusCode,
    ).toBe(201);
    await cycle(owner, ws, seat.binderDocumentId, 1, 40);

    expect((await mine(member)).map((d) => d.id)).toContain(seat.binderDocumentId);
    const stranger = await createActor('Stranger');
    expect(await mine(stranger)).toEqual([]);
  });

  test('a guest has none, even of a document they once reviewed as a member', async () => {
    const { owner, member, workspace, ws, doc } = await setUp();
    await cycle(owner, ws, doc.id, 1, 40);
    await markReviewed(member, ws, doc.id);
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(documents)
      .set({ reviewFrom: new Date(Date.now() - 40 * DAY_MS) })
      .where(eq(documents.id, doc.id));
    expect((await mine(member)).map((d) => d.id)).toEqual([doc.id]);

    await ownerDb
      .update(workspaceMembers)
      .set({ role: 'GUEST' })
      .where(
        and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, member.id)),
      );
    expect(await mine(member)).toEqual([]);
  });
});
