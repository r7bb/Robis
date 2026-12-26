import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, documents, textSnapshot, users } from '@robis/database';
import { and, asc, eq, like } from 'drizzle-orm';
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
 * Sharing a document by link: an editor lets anyone with the address read
 * it, read only, without an account. The page shows the title, the text
 * and when it changed, the workspace's name only when chosen; turning it
 * off or making a new link ends the old address at once; every address
 * that is not a live link is the same not found.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function setUp() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner, 'Studio');
  await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  return { owner, member, guest, workspace, ws };
}

async function startDocument(
  actor: Actor,
  ws: string,
  body: { title: string; kind?: 'text' | 'whiteboard'; draft?: boolean },
  text?: string,
) {
  const made = await request(`${ws}/documents`, { method: 'POST', actor, payload: body });
  expect(made.statusCode).toBe(201);
  const document = made.json().document as { id: string };
  if (text) {
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(documents)
      .set({ snapshot: textSnapshot(text), searchText: text })
      .where(eq(documents.id, document.id));
  }
  return document;
}

const linkAt = (ws: string, documentId: string) => `${ws}/documents/${documentId}/link`;
const share = (actor: Actor, ws: string, documentId: string, payload: unknown = {}) =>
  request(linkAt(ws, documentId), { method: 'PUT', actor, payload });
const tokenOf = (path: string) => path.replace(/^\/d\//, '');
const read = (token: string) => request(`/public/documents/${token}`);

describe('turning a link on', () => {
  test('an editor shares; the page shows the title, text and day, nothing else', async () => {
    const { member, ws } = await setUp();
    const doc = await startDocument(member, ws, { title: 'Launch plan' }, 'Ship on Friday.');

    const before = (await request(linkAt(ws, doc.id), { actor: member })).json();
    expect(before.link).toBeNull();
    const made = await share(member, ws, doc.id);
    expect(made.statusCode).toBe(200);
    const { path, showWorkspace } = made.json().link as { path: string; showWorkspace: boolean };
    expect(path).toMatch(/^\/d\/[A-Za-z0-9_-]{43}$/);
    expect(showWorkspace).toBe(false);

    const page = await read(tokenOf(path));
    expect(page.statusCode).toBe(200);
    expect(Object.keys(page.json()).sort()).toEqual([
      'text',
      'title',
      'updatedAt',
      'workspaceName',
    ]);
    expect(page.json()).toMatchObject({
      title: 'Launch plan',
      text: 'Ship on Friday.',
      workspaceName: null,
    });
    // No author, no email, nowhere in the answer.
    expect(page.body).not.toContain(member.email);
    expect(page.body).not.toContain(member.name);
    expect(page.headers['cache-control']).toBe('private, no-store');
    expect(page.headers['x-robots-tag']).toBe('noindex, nofollow');
    expect(page.headers['referrer-policy']).toBe('no-referrer');

    // The document page says it is shared.
    const opened = await request(`${ws}/documents/${doc.id}`, { actor: member });
    expect(opened.json().document.sharedByLink).toBe(true);
  });

  test('the workspace’s name shows only when chosen; sharing again keeps the address', async () => {
    const { owner, ws } = await setUp();
    const doc = await startDocument(owner, ws, { title: 'Notes' }, 'Hello');
    const first = (await share(owner, ws, doc.id)).json().link.path as string;
    const named = (await share(owner, ws, doc.id, { showWorkspace: true })).json().link;
    expect(named.path).toBe(first);
    expect(named.showWorkspace).toBe(true);
    expect((await read(tokenOf(first))).json().workspaceName).toBe('Studio');
    // Sharing again without saying keeps the choice.
    expect((await share(owner, ws, doc.id)).json().link.showWorkspace).toBe(true);
  });

  test('a guest cannot share, and a person needs a confirmed address', async () => {
    const { owner, guest, ws } = await setUp();
    const doc = await startDocument(owner, ws, { title: 'Notes' }, 'Hello');
    expect((await share(guest, ws, doc.id)).statusCode).toBe(403);
    expect((await request(linkAt(ws, doc.id), { actor: guest })).statusCode).toBe(403);

    const { ownerDb } = await getHarness();
    await ownerDb.update(users).set({ emailVerifiedAt: null }).where(eq(users.id, owner.id));
    expect((await share(owner, ws, doc.id)).statusCode).toBe(403);
  });

  test('a draft or a whiteboard is never shared', async () => {
    const { owner, ws } = await setUp();
    const draft = await startDocument(owner, ws, { title: 'Mine', draft: true }, 'Private');
    const board = await startDocument(owner, ws, { title: 'Sketch', kind: 'whiteboard' });
    const refusedDraft = await share(owner, ws, draft.id);
    expect(refusedDraft.statusCode).toBe(409);
    expect(refusedDraft.json().error).toBe('draft_not_shared');
    const refusedBoard = await share(owner, ws, board.id);
    expect(refusedBoard.statusCode).toBe(400);
    expect(refusedBoard.json().error).toBe('not_text');
  });
});

describe('agents', () => {
  test('an agent may not read a link’s address, nor the list of links', async () => {
    const { owner, ws, workspace } = await setUp();
    const doc = await startDocument(owner, ws, { title: 'Plan' }, 'Words');
    expect((await share(owner, ws, doc.id)).statusCode).toBe(200);
    const made = await request(`${ws}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Helper', role: 'MEMBER' },
    });
    expect(made.statusCode).toBe(201);
    const secret = made.json<{ token: { secret: string } }>().token.secret;
    const headers = { authorization: `Bearer ${secret}` };

    const link = await request(linkAt(ws, doc.id), { headers });
    expect(link.statusCode).toBe(403);
    expect(link.body).not.toContain('/d/');
    const list = await request(`/workspaces/${workspace.id}/document-links`, { headers });
    expect(list.statusCode).toBe(403);
  });
});

describe('ending a link', () => {
  test('turning it off ends it at once; every other address is the same not found', async () => {
    const { owner, workspace, ws } = await setUp();
    const doc = await startDocument(owner, ws, { title: 'Notes' }, 'Hello');
    const path = (await share(owner, ws, doc.id)).json().link.path as string;
    expect((await read(tokenOf(path))).statusCode).toBe(200);

    expect((await request(linkAt(ws, doc.id), { method: 'DELETE', actor: owner })).statusCode).toBe(
      204,
    );
    const revoked = await read(tokenOf(path));
    const wrong = await read('b'.repeat(43));
    const malformed = await read('not-a-token');
    for (const answer of [revoked, wrong, malformed]) expect(answer.statusCode).toBe(404);
    expect(revoked.body).toBe(wrong.body);
    expect(revoked.body).toBe(malformed.body);
    expect(revoked.headers['x-robots-tag']).toBe('noindex, nofollow');

    // Off already: not found, and the page no longer says shared.
    expect((await request(linkAt(ws, doc.id), { method: 'DELETE', actor: owner })).statusCode).toBe(
      404,
    );
    expect(
      (await request(`${ws}/documents/${doc.id}`, { actor: owner })).json().document.sharedByLink,
    ).toBe(false);

    // Turned on again, a new address.
    const again = (await share(owner, ws, doc.id)).json().link.path as string;
    expect(again).not.toBe(path);

    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ type: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          like(auditEvents.eventType, 'document.link_%'),
        ),
      )
      .orderBy(asc(auditEvents.seq));
    expect(trail.map((event) => event.type)).toEqual([
      'document.link_shared',
      'document.link_revoked',
      'document.link_shared',
    ]);
    expect(JSON.parse(String(trail[0]!.payload))).toMatchObject({
      title: 'Notes',
      showWorkspace: false,
    });
    // The address is the secret: never in the trail.
    expect(trail.some((event) => String(event.payload).includes(tokenOf(path)))).toBe(false);
  });

  test('a new link ends the old one and keeps the choice of name', async () => {
    const { owner, ws } = await setUp();
    const doc = await startDocument(owner, ws, { title: 'Notes' }, 'Hello');
    const old = (await share(owner, ws, doc.id, { showWorkspace: true })).json().link
      .path as string;
    const renewed = await request(`${linkAt(ws, doc.id)}/renew`, {
      method: 'POST',
      actor: owner,
      payload: {},
    });
    expect(renewed.statusCode).toBe(200);
    const fresh = renewed.json().link as { path: string; showWorkspace: boolean };
    expect(fresh.path).not.toBe(old);
    expect(fresh.showWorkspace).toBe(true);
    expect((await read(tokenOf(old))).statusCode).toBe(404);
    expect((await read(tokenOf(fresh.path))).statusCode).toBe(200);
  });

  test('deleting the document takes its link with it', async () => {
    const { owner, ws } = await setUp();
    const doc = await startDocument(owner, ws, { title: 'Notes' }, 'Hello');
    const path = (await share(owner, ws, doc.id)).json().link.path as string;
    await request(`${ws}/documents/${doc.id}`, { method: 'DELETE', actor: owner });
    expect((await read(tokenOf(path))).statusCode).toBe(404);
  });

  test('admins see every link and turn any off; members do not get the list', async () => {
    const { owner, member, ws } = await setUp();
    const doc = await startDocument(member, ws, { title: 'Member notes' }, 'Hello');
    const path = (await share(member, ws, doc.id)).json().link.path as string;

    expect((await request(`${ws}/document-links`, { actor: member })).statusCode).toBe(403);
    const listed = await request(`${ws}/document-links`, { actor: owner });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().links).toEqual([
      expect.objectContaining({
        documentId: doc.id,
        title: 'Member notes',
        path,
        showWorkspace: false,
        createdBy: 'Member',
      }),
    ]);

    expect((await request(linkAt(ws, doc.id), { method: 'DELETE', actor: owner })).statusCode).toBe(
      204,
    );
    expect((await read(tokenOf(path))).statusCode).toBe(404);
    expect((await request(`${ws}/document-links`, { actor: owner })).json().links).toEqual([]);
  });
});

describe('between workspaces', () => {
  test('another workspace cannot see, share or turn off this one’s links', async () => {
    const { owner, ws } = await setUp();
    const doc = await startDocument(owner, ws, { title: 'Notes' }, 'Hello');
    const path = (await share(owner, ws, doc.id)).json().link.path as string;

    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Elsewhere');
    const theirWs = `/workspaces/${theirs.id}`;
    expect((await share(stranger, theirWs, doc.id)).statusCode).toBe(404);
    expect(
      (await request(linkAt(theirWs, doc.id), { method: 'DELETE', actor: stranger })).statusCode,
    ).toBe(404);
    expect((await request(`${theirWs}/document-links`, { actor: stranger })).json().links).toEqual(
      [],
    );
    // Nor reach the workspace itself by its id.
    expect((await request(linkAt(ws, doc.id), { actor: stranger })).statusCode).toBe(404);
    expect((await read(tokenOf(path))).statusCode).toBe(200);
  });
});
