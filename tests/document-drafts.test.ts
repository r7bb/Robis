import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, documents, textSnapshot } from '@robis/database';
import { and, asc, eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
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
 * Private drafts: a document started as "Only me" is its writer's alone
 * until they publish it. Every read path leaves it out for anyone else, an
 * owner included: the list, opening it, search, history, comments and
 * following. Publishing shows it to the workspace; leaving the workspace
 * or deleting the account takes the drafts with it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function setUp() {
  const owner = await createActor('Owner');
  const writer = await createActor('Writer');
  const other = await createActor('Other');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner, 'Studio');
  await addMember(owner, workspace.id, writer, 'MEMBER');
  await addMember(owner, workspace.id, other, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  return { owner, writer, other, guest, workspace, ws };
}

async function start(
  actor: Actor,
  ws: string,
  body: { title: string; draft?: boolean; parentId?: string },
  text?: string,
) {
  const made = await request(`${ws}/documents`, { method: 'POST', actor, payload: body });
  expect(made.statusCode).toBe(201);
  const document = made.json().document as { id: string; draft: boolean; parentId: string | null };
  if (text) {
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(documents)
      .set({ snapshot: textSnapshot(text), searchText: text })
      .where(eq(documents.id, document.id));
  }
  return document;
}

const listed = async (actor: Actor, ws: string) =>
  ((await request(`${ws}/documents`, { actor })).json().documents as { id: string }[]).map(
    (d) => d.id,
  );
const found = async (actor: Actor, ws: string, q: string) =>
  (
    (await request(`${ws}/search?q=${encodeURIComponent(q)}`, { actor })).json().results as {
      id: string;
    }[]
  ).map((hit) => hit.id);
const publish = (actor: Actor, ws: string, documentId: string) =>
  request(`${ws}/documents/${documentId}/publish`, { method: 'POST', actor, payload: {} });

describe('a draft is its writer’s alone', () => {
  test('listed, opened and found by its writer only; admins and guests included', async () => {
    const { owner, writer, other, guest, ws } = await setUp();
    const draft = await start(writer, ws, { title: 'Quarterly zebra', draft: true }, 'Zebra plan');
    expect(draft.draft).toBe(true);
    const open = await start(writer, ws, { title: 'Open notes' });

    expect(await listed(writer, ws)).toContain(draft.id);
    expect((await request(`${ws}/documents/${draft.id}`, { actor: writer })).statusCode).toBe(200);
    expect(await found(writer, ws, 'zebra')).toContain(draft.id);

    for (const reader of [owner, other, guest]) {
      const theirs = await listed(reader, ws);
      expect(theirs).toContain(open.id);
      expect(theirs).not.toContain(draft.id);
      expect(await found(reader, ws, 'zebra')).toEqual([]);
      for (const path of [
        `${ws}/documents/${draft.id}`,
        `${ws}/documents/${draft.id}/versions`,
        `${ws}/documents/${draft.id}/comments`,
        `${ws}/documents/${draft.id}/follow`,
      ]) {
        expect((await request(path, { actor: reader })).statusCode).toBe(404);
      }
    }
  });

  test('nobody else may rename, move, delete, follow or publish it', async () => {
    const { owner, writer, ws } = await setUp();
    const draft = await start(writer, ws, { title: 'Mine', draft: true });
    const at = `${ws}/documents/${draft.id}`;
    const tries = [
      request(at, { method: 'PATCH', actor: owner, payload: { title: 'Theirs' } }),
      request(`${at}/parent`, { method: 'PUT', actor: owner, payload: { parentId: null } }),
      request(at, { method: 'DELETE', actor: owner }),
      request(`${at}/follow`, { method: 'PUT', actor: owner }),
      publish(owner, ws, draft.id),
    ];
    for (const answer of await Promise.all(tries)) expect(answer.statusCode).toBe(404);
    expect(await listed(writer, ws)).toContain(draft.id);
  });

  test('a guest cannot start a draft', async () => {
    const { guest, ws } = await setUp();
    const refused = await request(`${ws}/documents`, {
      method: 'POST',
      actor: guest,
      payload: { title: 'Sneaky', draft: true },
    });
    expect(refused.statusCode).toBe(403);
  });

  test('no comments on a draft: they wait until it is published', async () => {
    const { writer, ws } = await setUp();
    const draft = await start(writer, ws, { title: 'Mine', draft: true });
    const comment = () =>
      request(`${ws}/documents/${draft.id}/comments`, {
        method: 'POST',
        actor: writer,
        payload: { body: 'A note to self' },
      });
    const refused = await comment();
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('draft_no_comments');
    expect((await publish(writer, ws, draft.id)).statusCode).toBe(200);
    expect((await comment()).statusCode).toBe(201);
  });

  test('its trail never names it, and the workspace hears of it when published', async () => {
    const { writer, workspace, ws } = await setUp();
    const draft = await start(writer, ws, { title: 'Secret title', draft: true });
    await request(`${ws}/documents/${draft.id}`, {
      method: 'PATCH',
      actor: writer,
      payload: { title: 'Still secret' },
    });
    const { ownerDb } = await getHarness();
    const trail = async () =>
      ownerDb
        .select({ type: auditEvents.eventType, payload: auditEvents.payload })
        .from(auditEvents)
        .where(and(eq(auditEvents.workspaceId, workspace.id), eq(auditEvents.entityId, draft.id)))
        .orderBy(asc(auditEvents.seq));
    const before = await trail();
    expect(before.map((event) => event.type)).toEqual(['draft.created', 'draft.updated']);
    expect(before.some((event) => String(event.payload).toLowerCase().includes('secret'))).toBe(
      false,
    );
    // The workspace's activity feed leaves a draft's comings and goings out.
    const feed = (await request(`${ws}/activity`, { actor: writer })).json().events as {
      eventType: string;
    }[];
    expect(feed.some((event) => event.eventType.startsWith('draft.'))).toBe(false);

    await publish(writer, ws, draft.id);
    const after = await trail();
    expect(after.map((event) => event.type).at(-1)).toBe('document.published');
    expect(JSON.parse(String(after.at(-1)!.payload))).toMatchObject({ title: 'Still secret' });
  });
});

describe('publishing', () => {
  test('shows it to everyone; once only, by its writer', async () => {
    const { owner, writer, other, ws } = await setUp();
    const draft = await start(writer, ws, { title: 'Quarterly zebra', draft: true }, 'Zebra plan');

    const published = await publish(writer, ws, draft.id);
    expect(published.statusCode).toBe(200);
    expect(published.json().document.draft).toBe(false);

    for (const reader of [owner, other]) {
      expect(await listed(reader, ws)).toContain(draft.id);
      expect(await found(reader, ws, 'zebra')).toContain(draft.id);
      expect((await request(`${ws}/documents/${draft.id}`, { actor: reader })).statusCode).toBe(
        200,
      );
    }
    // Again: nothing to do, still published.
    const again = await publish(writer, ws, draft.id);
    expect(again.statusCode).toBe(200);
    expect(again.json().document.draft).toBe(false);
  });

  test('a page inside a draft is a draft; published, it leaves the draft for the top level', async () => {
    const { writer, other, ws } = await setUp();
    const outer = await start(writer, ws, { title: 'Outer', draft: true });

    const published = await request(`${ws}/documents`, {
      method: 'POST',
      actor: writer,
      payload: { title: 'Out in the open', parentId: outer.id },
    });
    expect(published.statusCode).toBe(400);
    expect(published.json().error).toBe('parent_is_draft');

    const inner = await start(writer, ws, { title: 'Inner', draft: true, parentId: outer.id });
    expect(inner.parentId).toBe(outer.id);
    const out = await publish(writer, ws, inner.id);
    expect(out.json().document).toMatchObject({ draft: false, parentId: null });
    expect(await listed(other, ws)).toContain(inner.id);
    expect(await listed(other, ws)).not.toContain(outer.id);
  });

  test('a published document cannot move into a draft, nor anyone into someone else’s', async () => {
    const { writer, other, ws } = await setUp();
    const draft = await start(writer, ws, { title: 'Mine', draft: true });
    const open = await start(writer, ws, { title: 'Open' });
    const intoDraft = await request(`${ws}/documents/${open.id}/parent`, {
      method: 'PUT',
      actor: writer,
      payload: { parentId: draft.id },
    });
    expect(intoDraft.json().error).toBe('parent_is_draft');

    const theirs = await start(other, ws, { title: 'Theirs', draft: true });
    const intoTheirs = await request(`${ws}/documents`, {
      method: 'POST',
      actor: writer,
      payload: { title: 'Mine too', draft: true, parentId: theirs.id },
    });
    expect(intoTheirs.statusCode).toBe(400);
    expect(intoTheirs.json().error).toBe('bad_parent');
  });
});

describe('between workspaces', () => {
  test('a draft is not found from another workspace, its writer’s own included', async () => {
    const { writer, ws } = await setUp();
    const draft = await start(writer, ws, { title: 'Mine', draft: true });
    const elsewhere = await createWorkspace(writer, 'Elsewhere');
    const there = `/workspaces/${elsewhere.id}`;
    expect((await request(`${there}/documents/${draft.id}`, { actor: writer })).statusCode).toBe(
      404,
    );
    expect(await listed(writer, there)).not.toContain(draft.id);
  });
});

describe('what happens to drafts', () => {
  test('they leave in the writer’s account copy', async () => {
    const { writer, ws } = await setUp();
    await start(writer, ws, { title: 'Mine', draft: true }, 'My words');
    await start(writer, ws, { title: 'Open' });
    const copy = await request('/me/export', {
      method: 'POST',
      actor: writer,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(copy.statusCode).toBe(200);
    expect(copy.json().drafts).toEqual([
      expect.objectContaining({ workspace: 'Studio', title: 'Mine', text: 'My words' }),
    ]);
  });

  test('leaving the workspace deletes them; published ones stay', async () => {
    const { owner, writer, ws } = await setUp();
    const draft = await start(writer, ws, { title: 'Mine', draft: true });
    const open = await start(writer, ws, { title: 'Open' });
    expect(
      (await request(`${ws}/members/me`, { method: 'DELETE', actor: writer })).statusCode,
    ).toBeLessThan(300);
    const { ownerDb } = await getHarness();
    const left = await ownerDb
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.createdBy, writer.id));
    expect(left.map((d) => d.id)).toEqual([open.id]);
    expect(await listed(owner, ws)).toContain(open.id);
    expect(draft.id).not.toBe(open.id);
  });

  test('deleting the account deletes them', async () => {
    const { writer, ws } = await setUp();
    await start(writer, ws, { title: 'Mine', draft: true });
    const open = await start(writer, ws, { title: 'Open' });
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: writer,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    const left = await ownerDb
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.createdBy, writer.id));
    expect(left.map((d) => d.id)).toEqual([open.id]);
  });
});
