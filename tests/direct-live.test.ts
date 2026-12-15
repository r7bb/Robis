import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { createGateway } from '@robis/realtime/gateway';
import type { ServerMessage } from '@robis/shared';
import postgres from 'postgres';
import { directWorkspace, say, startWith, turnOnDirect } from './direct-harness.ts';
import {
  type Actor,
  closeHarness,
  GATEWAY_TEST_ROLE,
  getHarness,
  resetDatabase,
  TEST_URL,
} from './harness.ts';

/**
 * Direct messages over the live socket (slice 2): a conversation's
 * participants hear that it changed and who is typing in it; everybody
 * else in the workspace, an owner too, hears nothing of it at all.
 */

let gateway: Awaited<ReturnType<typeof createGateway>>;
let listenClient: postgres.Sql;
let wsUrl: string;

/** Long enough for an event to have arrived had it been sent. */
const SETTLE_MS = 300;

beforeAll(async () => {
  // As the gateway's own role, so a grant it lacks fails here.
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
});

beforeEach(resetDatabase);

afterAll(async () => {
  await gateway.close();
  await listenClient.end({ timeout: 5 });
  await closeHarness();
});

/** A socket that keeps everything the gateway sends it. */
class Listener {
  readonly messages: ServerMessage[] = [];

  private constructor(private readonly socket: WebSocket) {
    socket.addEventListener('message', (event) => {
      this.messages.push(JSON.parse(String(event.data)) as ServerMessage);
    });
  }

  static async open(actor: Actor, workspaceId: string): Promise<Listener> {
    const socket = new WebSocket(wsUrl, { headers: { cookie: actor.cookie } } as never);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener('open', () => resolve(), { once: true });
      socket.addEventListener('error', () => reject(new Error('socket did not open')), {
        once: true,
      });
    });
    const listener = new Listener(socket);
    listener.send({ type: 'subscribe', workspaceId });
    await listener.waitFor((m) => m.type === 'ready');
    return listener;
  }

  send(message: unknown) {
    this.socket.send(JSON.stringify(message));
  }

  async waitFor(predicate: (message: ServerMessage) => boolean, timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const found = this.messages.find(predicate);
      if (found) return found;
      await Bun.sleep(25);
    }
    throw new Error(`Timed out. Heard: ${JSON.stringify(this.messages.map((m) => m.type))}`);
  }

  /** Whether anything about direct messages reached this socket. */
  heardDirect(): boolean {
    return this.messages.some(
      (m) =>
        m.type === 'typing.direct' || (m.type === 'event' && m.event.type.startsWith('direct')),
    );
  }

  close() {
    this.socket.close();
  }
}

const directChanged = (conversationId: string) => (m: ServerMessage) =>
  m.type === 'event' &&
  m.event.type === 'direct.changed' &&
  'conversationId' in m.event &&
  m.event.conversationId === conversationId;

describe('a new message', () => {
  test('reaches the other participant’s socket, and no one else’s', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const anaSocket = await Listener.open(ana, workspace.id);
    const ownerSocket = await Listener.open(owner, workspace.id);
    await Bun.sleep(100);

    const message = await say(sam, workspace.id, id, 'only for you');
    const heard = await anaSocket.waitFor(directChanged(id));
    // Ids only: nothing said travels.
    expect(JSON.stringify(heard)).not.toContain('only for you');
    expect(JSON.stringify(heard)).not.toContain(message.id);

    await Bun.sleep(SETTLE_MS);
    expect(ownerSocket.heardDirect()).toBe(false);
    anaSocket.close();
    ownerSocket.close();
  });
});

describe('typing', () => {
  test('reaches the other participant by name, and no one else', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const samSocket = await Listener.open(sam, workspace.id);
    const anaSocket = await Listener.open(ana, workspace.id);
    const ownerSocket = await Listener.open(owner, workspace.id);
    await Bun.sleep(100);

    samSocket.send({ type: 'typing.direct', conversationId: id });
    const heard = await anaSocket.waitFor((m) => m.type === 'typing.direct');
    expect(heard).toEqual({
      type: 'typing.direct',
      workspaceId: workspace.id,
      conversationId: id,
      userId: sam.id,
      name: 'Sam',
    });

    await Bun.sleep(SETTLE_MS);
    expect(ownerSocket.heardDirect()).toBe(false);
    // Not echoed back to the one typing.
    expect(samSocket.messages.some((m) => m.type === 'typing.direct')).toBe(false);
    samSocket.close();
    anaSocket.close();
    ownerSocket.close();
  });

  test('from someone outside the conversation goes nowhere', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const samSocket = await Listener.open(sam, workspace.id);
    const anaSocket = await Listener.open(ana, workspace.id);
    const ownerSocket = await Listener.open(owner, workspace.id);
    await Bun.sleep(100);

    ownerSocket.send({ type: 'typing.direct', conversationId: id });
    await Bun.sleep(SETTLE_MS);
    expect(samSocket.heardDirect()).toBe(false);
    expect(anaSocket.heardDirect()).toBe(false);
    samSocket.close();
    anaSocket.close();
    ownerSocket.close();
  });

  test('in a workspace with direct messages off goes nowhere', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const samSocket = await Listener.open(sam, workspace.id);
    const anaSocket = await Listener.open(ana, workspace.id);
    await turnOnDirect(owner, workspace.id, false);
    await Bun.sleep(100);

    samSocket.send({ type: 'typing.direct', conversationId: id });
    await Bun.sleep(SETTLE_MS);
    expect(anaSocket.heardDirect()).toBe(false);
    samSocket.close();
    anaSocket.close();
  });
});
