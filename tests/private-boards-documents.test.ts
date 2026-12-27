import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from 'bun:test';
import { readFileSync } from 'node:fs';
import {
  auditEvents,
  boardWatchers,
  documents,
  documentWatchers,
  ideaPages,
  notifications,
  notify,
} from '@robis/database';
import { createGateway } from '@robis/realtime/gateway';
import type { ServerMessage } from '@robis/shared';
import { and, eq, sql } from 'drizzle-orm';
import postgres from 'postgres';
import {
  type Actor,
  closeHarness,
  GATEWAY_TEST_ROLE,
  getHarness,
  request,
  resetDatabase,
  TEST_URL,
} from './harness.ts';
import { privateBoardWorld, type World } from './private-board-fixture.ts';

/**
 * Private boards and documents: a page takes its parent's board, so a page
 * under a private board's document is read by its people only; notices
 * about a board's documents, their comments and its decisions reach its
 * people only; making a board private turns off its documents' public
 * links and its outsiders' following; and an open document closes for
 * whoever may no longer read it.
 */

setDefaultTimeout(60_000);

let gateway: Awaited<ReturnType<typeof createGateway>>;
let listenClient: postgres.Sql;
let wsUrl: string;

beforeAll(async () => {
  const { gatewayDb } = await getHarness();
  const gatewayUrl = new URL(TEST_URL);
  gatewayUrl.username = GATEWAY_TEST_ROLE.role;
  gatewayUrl.password = GATEWAY_TEST_ROLE.password;
  listenClient = postgres(gatewayUrl.toString(), { max: 1, prepare: false, onnotice: () => {} });
  gateway = await createGateway({
    db: gatewayDb,
    listenClient,
    port: 0,
    webOrigin: 'http://localhost:3000',
  });
  wsUrl = `ws://127.0.0.1:${gateway.port}/ws`;
}, 60_000);

beforeEach(resetDatabase);

afterAll(async () => {
  await gateway.close();
  await listenClient.end({ timeout: 5 });
  await closeHarness();
});

const ws = (world: World) => `/workspaces/${world.workspace.id}`;

type Doc = { id: string; projectId: string | null; parentId: string | null };

async function makeDocument(world: World, actor: Actor, payload: Record<string, unknown>) {
  const made = await request(`${ws(world)}/documents`, { method: 'POST', actor, payload });
  expect([payload.title, made.statusCode]).toEqual([payload.title, 201]);
  return made.json().document as Doc;
}

const readAs = (world: World, actor: Actor, id: string) =>
  request(`${ws(world)}/documents/${id}`, { actor });

const moveUnder = (world: World, id: string, parentId: string | null) =>
  request(`${ws(world)}/documents/${id}/parent`, {
    method: 'PUT',
    actor: world.owner,
    payload: { parentId },
  });

const makePrivate = (world: World, projectId: string, keep: string[] = []) =>
  request(`${ws(world)}/projects/${projectId}/privacy`, {
    method: 'PUT',
    actor: world.owner,
    payload: { private: true, keep },
  });

async function boardOf(id: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .select({ projectId: documents.projectId })
    .from(documents)
    .where(eq(documents.id, id));
  return row?.projectId ?? null;
}

/** A page made before pages took their parent's board: none of its own. */
async function legacyPage(world: World, parentId: string, title: string) {
  const { ownerDb } = await getHarness();
  const [row] = await ownerDb
    .insert(documents)
    .values({
      workspaceId: world.workspace.id,
      parentId,
      projectId: null,
      title,
      kind: 'text',
      createdBy: world.owner.id,
    })
    .returning({ id: documents.id });
  return row!.id;
}

describe('a page under a private board’s document', () => {
  test('takes the board when made, moved or published, and refuses another board', async () => {
    const world = await privateBoardWorld();
    const { member } = world.outsiders;
    const { insider } = world.insiders;
    const notes = await makeDocument(world, world.owner, {
      title: 'Hush notes',
      projectId: world.board.id,
    });

    const page = await makeDocument(world, world.owner, { title: 'Hush page', parentId: notes.id });
    expect(page.projectId).toBe(world.board.id);
    expect((await readAs(world, member, page.id)).statusCode).toBe(404);
    expect((await readAs(world, insider, page.id)).statusCode).toBe(200);

    const elsewhere = await request(`${ws(world)}/documents`, {
      method: 'POST',
      actor: world.owner,
      payload: { title: 'Wrong board', parentId: notes.id, projectId: world.open.id },
    });
    expect(elsewhere.statusCode).toBe(400);
    expect(elsewhere.json().error).toBe('board_mismatch');

    // Moved in with a page of its own: both become the board's.
    const loose = await makeDocument(world, world.owner, { title: 'Loose page' });
    const looseChild = await makeDocument(world, world.owner, {
      title: 'Loose child',
      parentId: loose.id,
    });
    expect((await moveUnder(world, loose.id, notes.id)).statusCode).toBe(200);
    expect(await boardOf(loose.id)).toBe(world.board.id);
    expect(await boardOf(looseChild.id)).toBe(world.board.id);
    expect((await readAs(world, member, looseChild.id)).statusCode).toBe(404);

    // A page of another board does not move in.
    const open = await makeDocument(world, world.owner, {
      title: 'Open notes',
      projectId: world.open.id,
    });
    const refused = await moveUnder(world, open.id, notes.id);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('board_mismatch');
    expect(await boardOf(open.id)).toBe(world.open.id);

    // A draft inside it, once published, is the board's.
    const draft = await makeDocument(world, world.owner, {
      title: 'Draft page',
      parentId: notes.id,
      draft: true,
    });
    const published = await request(`${ws(world)}/documents/${draft.id}/publish`, {
      method: 'POST',
      actor: world.owner,
    });
    expect(published.statusCode).toBe(200);
    expect(published.json().document.projectId).toBe(world.board.id);
    expect((await readAs(world, member, draft.id)).statusCode).toBe(404);
  });

  test('pages made before take the board when it goes private, and the backfill gives the rest theirs', async () => {
    const world = await privateBoardWorld();
    const { member } = world.outsiders;
    const open = await makeDocument(world, world.owner, {
      title: 'Open notes',
      projectId: world.open.id,
    });
    const old = await legacyPage(world, open.id, 'Old page');
    const older = await legacyPage(world, old, 'Older page');
    expect((await readAs(world, member, older)).statusCode).toBe(200);

    expect((await makePrivate(world, world.open.id)).statusCode).toBe(200);
    expect(await boardOf(old)).toBe(world.open.id);
    expect(await boardOf(older)).toBe(world.open.id);
    expect((await readAs(world, member, older)).statusCode).toBe(404);

    // The migration's backfill, for pages under a board that was private already.
    const notes = await makeDocument(world, world.owner, {
      title: 'Hush notes',
      projectId: world.board.id,
    });
    const deep = await legacyPage(world, await legacyPage(world, notes.id, 'Mid'), 'Deep');
    const { ownerDb } = await getHarness();
    const migration = readFileSync(
      new URL('../backend/database/migrations/0219_private_boards.sql', import.meta.url),
      'utf8',
    );
    const backfill = migration.slice(migration.indexOf('with recursive up('));
    await ownerDb.execute(sql.raw(backfill));
    await ownerDb.execute(sql.raw(backfill));
    expect(await boardOf(deep)).toBe(world.board.id);
    expect((await readAs(world, member, deep)).statusCode).toBe(404);
  });
});

describe('notices about a private board’s documents and decisions', () => {
  test('are made for its people only, and kept from anyone taken off', async () => {
    const world = await privateBoardWorld();
    const { member } = world.outsiders;
    const { insider } = world.insiders;
    const { db, ownerDb } = await getHarness();
    const notes = await makeDocument(world, world.owner, {
      title: 'Hush notes',
      projectId: world.board.id,
    });
    const said = await request(`${ws(world)}/documents/${notes.id}/comments`, {
      method: 'POST',
      actor: world.owner,
      payload: { body: 'A quiet word' },
    });
    expect(said.statusCode).toBe(201);
    const commentId = said.json().comment.id as string;
    const decided = await request(`${ws(world)}/decisions`, {
      method: 'POST',
      actor: world.owner,
      payload: { title: 'Hush call', statement: 'We keep it quiet', projectId: world.board.id },
    });
    expect(decided.statusCode).toBe(201);
    const decisionId = decided.json().decision.id as string;

    const about = [
      { entityType: 'document', entityId: notes.id, payload: {} },
      { entityType: 'document_comment', entityId: commentId, payload: { documentId: notes.id } },
      { entityType: 'decision', entityId: decisionId, payload: { decisionId } },
      // Named only in the payload.
      { entityType: 'workspace', entityId: null, payload: { documentId: notes.id } },
    ];
    for (const [n, subject] of about.entries()) {
      await notify(
        db,
        [member, insider].map((person) => ({
          ...subject,
          userId: person.id,
          workspaceId: world.workspace.id,
          actorId: world.owner.id,
          kind: 'mention',
          dedupeKey: `pb-doc:${n}:${person.id}`,
        })),
      );
    }
    const madeFor = async (person: Actor) =>
      (
        await ownerDb
          .select({ id: notifications.id })
          .from(notifications)
          .where(eq(notifications.userId, person.id))
      ).length;
    expect(await madeFor(member)).toBe(0);
    expect(await madeFor(insider)).toBe(about.length);

    // Taken off the board: what they were told there is no longer shown.
    const before = await request('/notifications', { actor: insider });
    expect(before.body).toContain(notes.id);
    const removed = await request(`${ws(world)}/projects/${world.board.id}/people/${insider.id}`, {
      method: 'DELETE',
      actor: world.owner,
    });
    expect(removed.statusCode).toBe(200);
    const after = await request('/notifications', { actor: insider });
    expect(after.statusCode).toBe(200);
    expect(after.body).not.toContain(notes.id);
    expect(after.body).not.toContain(decisionId);
  });

  test('whoever is not on a board made private stops following it and its documents', async () => {
    const world = await privateBoardWorld();
    const { member } = world.outsiders;
    const { insider } = world.insiders;
    const { ownerDb } = await getHarness();
    const open = await makeDocument(world, world.owner, {
      title: 'Open notes',
      projectId: world.open.id,
    });
    for (const person of [member, insider]) {
      const followed = await request(`${ws(world)}/documents/${open.id}/follow`, {
        method: 'PUT',
        actor: person,
      });
      expect(followed.statusCode).toBe(200);
      const watched = await request(`${ws(world)}/projects/${world.open.id}/watch`, {
        method: 'PUT',
        actor: person,
      });
      expect(watched.statusCode).toBe(200);
    }
    expect((await makePrivate(world, world.open.id, [insider.id])).statusCode).toBe(200);

    const followers = async () =>
      (
        await ownerDb
          .select({ userId: documentWatchers.userId })
          .from(documentWatchers)
          .where(eq(documentWatchers.documentId, open.id))
      ).map((row) => row.userId);
    const watchers = async () =>
      (
        await ownerDb
          .select({ userId: boardWatchers.userId })
          .from(boardWatchers)
          .where(eq(boardWatchers.projectId, world.open.id))
      ).map((row) => row.userId);
    expect(await followers()).not.toContain(member.id);
    expect(await followers()).toContain(insider.id);
    expect(await watchers()).toEqual([insider.id]);

    // Taken off it later: the same.
    const removed = await request(`${ws(world)}/projects/${world.open.id}/people/${insider.id}`, {
      method: 'DELETE',
      actor: world.owner,
    });
    expect(removed.statusCode).toBe(200);
    expect(await followers()).not.toContain(insider.id);
    expect(await watchers()).toEqual([]);
  });
});

describe('public links and pages of a private board', () => {
  const linkOf = (world: World, id: string) => `${ws(world)}/documents/${id}/link`;
  const readLink = (path: string) => request(`/public/documents/${path.replace(/^\/d\//, '')}`);

  test('a private board’s document is not shared; making a board private turns its links off', async () => {
    const world = await privateBoardWorld();
    const { ownerDb } = await getHarness();
    const notes = await makeDocument(world, world.owner, {
      title: 'Hush notes',
      projectId: world.board.id,
    });
    const refused = await request(linkOf(world, notes.id), {
      method: 'PUT',
      actor: world.owner,
      payload: {},
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('private_board');

    const open = await makeDocument(world, world.owner, {
      title: 'Open notes',
      projectId: world.open.id,
    });
    const shared = await request(linkOf(world, open.id), {
      method: 'PUT',
      actor: world.owner,
      payload: {},
    });
    expect(shared.statusCode).toBe(200);
    const path = shared.json().link.path as string;
    expect((await readLink(path)).statusCode).toBe(200);

    await ownerDb.insert(ideaPages).values({
      workspaceId: world.workspace.id,
      projectId: world.open.id,
      token: 'i'.repeat(43),
      voteSalt: 's'.repeat(43),
      enabled: true,
    });
    const losing = await request(`${ws(world)}/projects/${world.open.id}/privacy/would-lose`, {
      actor: world.owner,
    });
    expect(losing.statusCode).toBe(200);
    expect(losing.json().openToAnyone).toEqual({
      ideaPage: true,
      requestForm: false,
      sharedDocuments: 1,
    });

    expect((await makePrivate(world, world.open.id)).statusCode).toBe(200);
    expect((await readLink(path)).statusCode).toBe(404);
    const trail = await ownerDb
      .select({ id: auditEvents.id })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.entityId, open.id), eq(auditEvents.eventType, 'document.link_revoked')),
      );
    expect(trail).toHaveLength(1);
  });

  test('a shared page moved under a private board’s document shows nothing', async () => {
    const world = await privateBoardWorld();
    const loose = await makeDocument(world, world.owner, { title: 'Loose page' });
    const shared = await request(linkOf(world, loose.id), {
      method: 'PUT',
      actor: world.owner,
      payload: {},
    });
    expect(shared.statusCode).toBe(200);
    const path = shared.json().link.path as string;
    const notes = await makeDocument(world, world.owner, {
      title: 'Hush notes',
      projectId: world.board.id,
    });
    expect((await moveUnder(world, loose.id, notes.id)).statusCode).toBe(200);
    expect((await readLink(path)).statusCode).toBe(404);
  });
});

/** A socket that keeps every message the gateway sends it. */
class Listener {
  readonly messages: ServerMessage[] = [];
  private constructor(readonly socket: WebSocket) {
    socket.addEventListener('message', (event) => {
      this.messages.push(JSON.parse(String(event.data)) as ServerMessage);
    });
  }

  static async open(actor: Actor, workspaceId: string) {
    const socket = new WebSocket(wsUrl, { headers: { cookie: actor.cookie } } as never);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener('open', () => resolve(), { once: true });
      socket.addEventListener('error', () => reject(new Error('socket did not open')), {
        once: true,
      });
    });
    const listener = new Listener(socket);
    socket.send(JSON.stringify({ type: 'subscribe', workspaceId }));
    await listener.until((m) => m.type === 'ready');
    return listener;
  }

  send(message: unknown) {
    this.socket.send(JSON.stringify(message));
  }

  async until(predicate: (message: ServerMessage) => boolean, timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const found = this.messages.find(predicate);
      if (found) return found;
      await Bun.sleep(25);
    }
    throw new Error(`Timed out; heard ${JSON.stringify(this.messages.map((m) => m.type))}`);
  }

  close() {
    this.socket.close();
  }
}

const closedFor = (m: ServerMessage) => m.type === 'error' && m.message === 'Document not found';

describe('an open document of a private board', () => {
  test('closes for someone taken off the board, at once', async () => {
    const world = await privateBoardWorld();
    const { insider } = world.insiders;
    const notes = await makeDocument(world, world.owner, {
      title: 'Hush notes',
      projectId: world.board.id,
    });
    const editor = await Listener.open(insider, world.workspace.id);
    editor.send({ type: 'doc.open', documentId: notes.id });
    await editor.until((m) => m.type === 'doc.sync');
    expect(editor.messages.some(closedFor)).toBe(false);

    const removed = await request(`${ws(world)}/projects/${world.board.id}/people/${insider.id}`, {
      method: 'DELETE',
      actor: world.owner,
    });
    expect(removed.statusCode).toBe(200);
    await editor.until(closedFor);
    editor.close();
  });

  test('closes on the next look when access ends without a word to the gateway', async () => {
    const world = await privateBoardWorld();
    const { insider } = world.insiders;
    const notes = await makeDocument(world, world.owner, {
      title: 'Hush notes',
      projectId: world.board.id,
    });
    const editor = await Listener.open(insider, world.workspace.id);
    editor.send({ type: 'doc.open', documentId: notes.id });
    await editor.until((m) => m.type === 'doc.sync');

    const { ownerDb } = await getHarness();
    await ownerDb.execute(
      sql`delete from project_members where project_id = ${world.board.id} and user_id = ${insider.id}`,
    );
    await gateway.recheckFeeds();
    await editor.until(closedFor);
    editor.close();
  });

  test('closes at once when its board is deleted', async () => {
    const world = await privateBoardWorld();
    const { insider } = world.insiders;
    const notes = await makeDocument(world, world.owner, {
      title: 'Hush notes',
      projectId: world.board.id,
    });
    const editor = await Listener.open(insider, world.workspace.id);
    editor.send({ type: 'doc.open', documentId: notes.id });
    await editor.until((m) => m.type === 'doc.sync');

    const deleted = await request(`${ws(world)}/projects/${world.board.id}`, {
      method: 'DELETE',
      actor: world.owner,
    });
    expect(deleted.statusCode).toBe(204);
    await editor.until(closedFor);
    editor.close();
  });

  test('closes for an outsider at once when the page moves onto a private board', async () => {
    const world = await privateBoardWorld();
    const { member } = world.outsiders;
    const shelf = await makeDocument(world, world.owner, {
      title: 'Hush shelf',
      projectId: world.board.id,
    });
    const page = await makeDocument(world, world.owner, { title: 'Loose page' });
    const editor = await Listener.open(member, world.workspace.id);
    editor.send({ type: 'doc.open', documentId: page.id });
    await editor.until((m) => m.type === 'doc.sync');
    expect(editor.messages.some(closedFor)).toBe(false);

    const moved = await request(`${ws(world)}/documents/${page.id}/parent`, {
      method: 'PUT',
      actor: world.owner,
      payload: { parentId: shelf.id },
    });
    expect(moved.statusCode).toBe(200);
    expect(await boardOf(page.id)).toBe(world.board.id);
    await editor.until(closedFor);
    editor.close();
  });
});
