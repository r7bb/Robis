import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  documentText,
  documentUpdates,
  loadDocument,
  minutes,
  publishEvent,
} from '@robis/database';
import { createGateway } from '@robis/realtime/gateway';
import type { ServerMessage } from '@robis/shared';
import { eq } from 'drizzle-orm';
import postgres from 'postgres';
import * as Y from 'yjs';
import {
  type Actor,
  closeHarness,
  createActor,
  createWorkspace,
  GATEWAY_TEST_ROLE,
  getHarness,
  request,
  resetDatabase,
  TEST_URL,
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * Approved minutes on the live gateway (O5): the document still opens to
 * be read, but an edit, typed or a restore from its history (both are
 * edits over the socket), is refused with a message, reaches no other
 * editor and is never stored. A document approved while open stops taking
 * edits as soon as the approval is told.
 */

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

class Client {
  readonly messages: ServerMessage[] = [];
  private constructor(private readonly socket: WebSocket) {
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
    const client = new Client(socket);
    socket.send(JSON.stringify({ type: 'subscribe', workspaceId }));
    await client.until((m) => m.type === 'ready');
    return client;
  }

  async until(predicate: (message: ServerMessage) => boolean, timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const found = this.messages.find(predicate);
      if (found) return found;
      await Bun.sleep(25);
    }
    throw new Error(`Timed out. Received: ${JSON.stringify(this.messages.map((m) => m.type))}`);
  }

  /** Open the document and return a copy of it as the gateway holds it. */
  async openDocument(documentId: string) {
    this.socket.send(JSON.stringify({ type: 'doc.open', documentId }));
    const sync = (await this.until((m) => m.type === 'doc.sync')) as Extract<
      ServerMessage,
      { type: 'doc.sync' }
    >;
    const doc = new Y.Doc();
    Y.applyUpdate(doc, new Uint8Array(Buffer.from(sync.update, 'base64')));
    return doc;
  }

  /** Type into the copy and send the edit, as the editor does. */
  type(documentId: string, doc: Y.Doc, change: (text: Y.Text) => void) {
    const before = Y.encodeStateVector(doc);
    change(doc.getText('content'));
    const update = Y.encodeStateAsUpdate(doc, before);
    this.socket.send(
      JSON.stringify({
        type: 'doc.update',
        documentId,
        update: Buffer.from(update).toString('base64'),
      }),
    );
  }

  close() {
    this.socket.close();
  }
}

/** Long enough for the gateway's half-second debounce to have stored anything it took. */
const PAST_PERSIST_MS = 1200;

/** A workspace with a meeting and its minutes document, the minutes in `state`. */
async function minutesWorld(state: 'draft' | 'approved') {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Student Senate');
  await turnOnOrganizationMode(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const meeting = await request(`${ws}/meetings`, {
    method: 'POST',
    actor: owner,
    payload: { title: 'Senate, 12 January', startsAt: new Date(Date.now() + 3_600_000) },
  });
  expect(meeting.statusCode).toBe(201);
  const drafted = await request(`${ws}/meetings/${meeting.json().meeting.id}/minutes`, {
    method: 'POST',
    actor: owner,
  });
  expect(drafted.statusCode).toBe(201);
  const view = drafted.json().minutes as { id: string; document: { id: string } };
  const text = await textOf(view.document.id);
  if (state === 'approved') await approve(view.id, text);
  return { owner, workspace, minutesId: view.id, documentId: view.document.id, text };
}

/** Mark minutes approved as an adopted motion would leave them, for the gateway's sake. */
/** Mark minutes submitted as the chair's submit leaves them: frozen as they read. */
async function submit(minutesId: string, text: string) {
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(minutes)
    .set({
      state: 'submitted',
      submittedAt: new Date(),
      submittedHash: new Bun.CryptoHasher('sha256').update(text).digest('hex'),
    })
    .where(eq(minutes.id, minutesId));
}

async function approve(minutesId: string, text: string) {
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(minutes)
    .set({
      state: 'approved',
      version: 1,
      approvedAt: new Date(),
      contentHash: new Bun.CryptoHasher('sha256').update(text).digest('hex'),
    })
    .where(eq(minutes.id, minutesId));
}

async function textOf(documentId: string) {
  const { db } = await getHarness();
  return documentText(await loadDocument(db, documentId));
}

async function storedEdits(documentId: string) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({ seq: documentUpdates.seq })
    .from(documentUpdates)
    .where(eq(documentUpdates.documentId, documentId));
}

const refusedMessage = (m: ServerMessage) => m.type === 'error' && /read only/.test(m.message);

describe('approved minutes on the live gateway', () => {
  test('open to read; a typed edit or a restore is refused, reaches nobody and is not stored', async () => {
    const world = await minutesWorld('approved');
    const writer = await Client.open(world.owner, world.workspace.id);
    const reader = await Client.open(world.owner, world.workspace.id);
    const copy = await writer.openDocument(world.documentId);
    await reader.openDocument(world.documentId);
    expect(copy.getText('content').toString()).toBe(world.text);

    writer.type(world.documentId, copy, (text) => text.insert(text.length, '\nAdded later.'));
    await writer.until(refusedMessage);
    // A restore from history replaces the whole text, as one edit: refused the same.
    writer.type(world.documentId, copy, (text) => {
      text.delete(0, text.length);
      text.insert(0, 'An older version.');
    });
    await Bun.sleep(PAST_PERSIST_MS);

    expect(reader.messages.some((m) => m.type === 'doc.update')).toBe(false);
    expect(await storedEdits(world.documentId)).toEqual([]);
    expect(await textOf(world.documentId)).toBe(world.text);
    writer.close();
    reader.close();
  });

  test('approved while open: edits before it are stored, edits after it are refused', async () => {
    const world = await minutesWorld('draft');
    const writer = await Client.open(world.owner, world.workspace.id);
    const copy = await writer.openDocument(world.documentId);

    writer.type(world.documentId, copy, (text) => text.insert(text.length, 'Before.'));
    await Bun.sleep(PAST_PERSIST_MS);
    expect((await storedEdits(world.documentId)).length).toBe(1);
    const approvedText = await textOf(world.documentId);
    expect(approvedText).toEndWith('Before.');

    await approve(world.minutesId, approvedText);
    const { ownerDb } = await getHarness();
    await publishEvent(ownerDb, {
      type: 'minutes.changed',
      workspaceId: world.workspace.id,
      meetingId: (
        await ownerDb
          .select({ meetingId: minutes.meetingId })
          .from(minutes)
          .where(eq(minutes.id, world.minutesId))
      )[0]!.meetingId,
      documentId: world.documentId,
      actorId: world.owner.id,
    });
    await writer.until((m) => m.type === 'event' && m.event.type === 'minutes.changed');

    writer.type(world.documentId, copy, (text) => text.insert(text.length, ' After.'));
    await writer.until(refusedMessage);
    await Bun.sleep(PAST_PERSIST_MS);
    expect((await storedEdits(world.documentId)).length).toBe(1);
    expect(await textOf(world.documentId)).toBe(approvedText);
    writer.close();
  });

  test('submitted behind its back: the stored edit is refused and dropped, never retried', async () => {
    const world = await minutesWorld('draft');
    const writer = await Client.open(world.owner, world.workspace.id);
    const copy = await writer.openDocument(world.documentId);
    // Submitted with no word to the gateway: the database's trigger holds the line.
    await submit(world.minutesId, world.text);
    writer.type(world.documentId, copy, (text) => text.insert(text.length, 'Sneaked in.'));
    await writer.until(refusedMessage);
    await Bun.sleep(PAST_PERSIST_MS * 2);
    expect(await storedEdits(world.documentId)).toEqual([]);
    expect(await textOf(world.documentId)).toBe(world.text);
    // The room now refuses at once.
    writer.type(world.documentId, copy, (text) => text.insert(0, 'Again.'));
    await Bun.sleep(300);
    expect(writer.messages.filter(refusedMessage).length).toBeGreaterThanOrEqual(2);
    writer.close();
  });
});
