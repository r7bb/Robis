import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { createGateway } from '@robis/realtime/gateway';
import type { HuddleSignal, ServerMessage } from '@robis/shared';
import postgres from 'postgres';
import { directWorkspace, startWith } from './direct-harness.ts';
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
} from './harness.ts';

/**
 * Voice huddles over the live socket: who hears that one is on, that a
 * handshake goes from one person in it to another and nowhere else, that
 * no one outside a room's workspace or a conversation gets in, and that a
 * closed tab is out of its huddle at once.
 */

let gateway: Awaited<ReturnType<typeof createGateway>>;
let listenClient: postgres.Sql;
let wsUrl: string;

/** Long enough for a message to have arrived had it been sent. */
const SETTLE_MS = 300;

beforeAll(async () => {
  // As the gateway's own role, so a grant it lacks (a room's id) fails here.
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

  async waitFor<T extends ServerMessage['type']>(
    predicate: (message: ServerMessage) => message is Extract<ServerMessage, { type: T }>,
    timeoutMs?: number,
  ): Promise<Extract<ServerMessage, { type: T }>>;
  async waitFor(
    predicate: (message: ServerMessage) => boolean,
    timeoutMs?: number,
  ): Promise<ServerMessage>;
  async waitFor(predicate: (message: ServerMessage) => boolean, timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const found = this.messages.find(predicate);
      if (found) return found;
      await Bun.sleep(25);
    }
    throw new Error(`Timed out. Heard: ${JSON.stringify(this.messages.map((m) => m.type))}`);
  }

  heardHuddle(): boolean {
    return this.messages.some((m) => m.type.startsWith('huddle.'));
  }

  close() {
    this.socket.close();
  }
}

const joinedMessage = (m: ServerMessage): m is Extract<ServerMessage, { type: 'huddle.joined' }> =>
  m.type === 'huddle.joined';

const offer: HuddleSignal = {
  kind: 'description',
  description: { type: 'offer', sdp: 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n' },
};

async function firstRoom(actor: Actor, workspaceId: string): Promise<string> {
  const channels = await request(`/workspaces/${workspaceId}/channels`, { actor });
  return channels.json().channels[0].id as string;
}

describe('a room’s huddle', () => {
  test('is heard of in the workspace, and a handshake goes to the one it is for', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const roomId = await firstRoom(owner, workspace.id);
    const place = { kind: 'room', id: roomId };
    const samSocket = await Listener.open(sam, workspace.id);
    const anaSocket = await Listener.open(ana, workspace.id);
    const ownerSocket = await Listener.open(owner, workspace.id);

    samSocket.send({ type: 'huddle.join', place });
    const joined = await samSocket.waitFor(joinedMessage);
    expect(joined.people.map((p) => p.userId)).toEqual([sam.id]);
    // Public STUN by default, and no relay.
    expect(joined.iceServers.every((server) => server.username === undefined)).toBe(true);
    await ownerSocket.waitFor((m) => m.type === 'huddle.state' && m.people.length === 1);

    anaSocket.send({ type: 'huddle.join', place });
    const anaJoined = await anaSocket.waitFor(joinedMessage);
    expect(anaJoined.people.map((p) => p.userId).sort()).toEqual([sam.id, ana.id].sort());

    anaSocket.send({ type: 'huddle.signal', to: joined.you, signal: offer });
    const heard = await samSocket.waitFor((m) => m.type === 'huddle.signal');
    expect(heard).toEqual({
      type: 'huddle.signal',
      workspaceId: workspace.id,
      from: anaJoined.you,
      signal: offer,
    });

    await Bun.sleep(SETTLE_MS);
    // The owner is not in it: told who is, never passed a handshake.
    expect(ownerSocket.messages.some((m) => m.type === 'huddle.signal')).toBe(false);
    samSocket.close();
    anaSocket.close();
    ownerSocket.close();
  });

  test('cannot be joined, or seen, from another workspace with its room id', async () => {
    const { owner, workspace, sam } = await directWorkspace();
    const roomId = await firstRoom(owner, workspace.id);
    const outsider = await createActor('Outsider');
    const theirs = await createWorkspace(outsider);
    const samSocket = await Listener.open(sam, workspace.id);
    const outsiderSocket = await Listener.open(outsider, theirs.id);

    samSocket.send({ type: 'huddle.join', place: { kind: 'room', id: roomId } });
    const joined = await samSocket.waitFor(joinedMessage);

    outsiderSocket.send({ type: 'huddle.join', place: { kind: 'room', id: roomId } });
    const refused = await outsiderSocket.waitFor((m) => m.type === 'huddle.refused');
    expect(refused).toMatchObject({ reason: 'not_allowed' });
    outsiderSocket.send({ type: 'huddle.signal', to: joined.you, signal: offer });
    outsiderSocket.send({ type: 'huddle.look', place: { kind: 'room', id: roomId } });

    await Bun.sleep(SETTLE_MS);
    expect(samSocket.messages.some((m) => m.type === 'huddle.signal')).toBe(false);
    expect(outsiderSocket.messages.some((m) => m.type === 'huddle.state')).toBe(false);
    samSocket.close();
    outsiderSocket.close();
  });

  test('loses someone whose tab closes, at once', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const roomId = await firstRoom(owner, workspace.id);
    const place = { kind: 'room', id: roomId };
    const samSocket = await Listener.open(sam, workspace.id);
    const anaSocket = await Listener.open(ana, workspace.id);
    samSocket.send({ type: 'huddle.join', place });
    await samSocket.waitFor(joinedMessage);
    await anaSocket.waitFor((m) => m.type === 'huddle.state' && m.people.length === 1);

    const before = anaSocket.messages.length;
    samSocket.close();
    await anaSocket.waitFor(
      (m) =>
        m.type === 'huddle.state' &&
        m.people.length === 0 &&
        anaSocket.messages.indexOf(m) >= before,
    );
    anaSocket.send({ type: 'huddle.look', place });
    await Bun.sleep(SETTLE_MS);
    const latest = anaSocket.messages.filter((m) => m.type === 'huddle.state').at(-1);
    expect(latest).toMatchObject({ people: [] });
    anaSocket.close();
  });
});

describe('a direct conversation’s huddle', () => {
  test('is for its participants alone: anyone else is refused and hears nothing', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    const place = { kind: 'direct', id };
    const samSocket = await Listener.open(sam, workspace.id);
    const anaSocket = await Listener.open(ana, workspace.id);
    const ownerSocket = await Listener.open(owner, workspace.id);

    samSocket.send({ type: 'huddle.join', place });
    await samSocket.waitFor(joinedMessage);
    await anaSocket.waitFor((m) => m.type === 'huddle.state' && m.people.length === 1);

    ownerSocket.send({ type: 'huddle.join', place });
    await ownerSocket.waitFor((m) => m.type === 'huddle.refused');
    await Bun.sleep(SETTLE_MS);
    expect(ownerSocket.messages.some((m) => m.type === 'huddle.state')).toBe(false);
    expect(ownerSocket.heardHuddle()).toBe(true);
    samSocket.close();
    anaSocket.close();
    ownerSocket.close();
  });
});
