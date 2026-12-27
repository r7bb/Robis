import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { createGateway } from '@robis/realtime/gateway';
import type { ServerMessage } from '@robis/shared';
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
import { expectNothingOf, privateBoardWorld } from './private-board-fixture.ts';

/**
 * Private boards on the live feed: an event about a private board (an
 * issue, a comment, the board itself) reaches only the sockets of its
 * people, an admin's included only once they are on it.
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
  // The first build of the harness can outlast a hook's usual five seconds.
}, 60_000);

beforeEach(resetDatabase);

afterAll(async () => {
  await gateway.close();
  await listenClient.end({ timeout: 5 });
  await closeHarness();
});

/** A socket that keeps every message the gateway sends it, as text. */
class Listener {
  readonly messages: ServerMessage[] = [];
  readonly raw: string[] = [];
  private constructor(private readonly socket: WebSocket) {
    socket.addEventListener('message', (event) => {
      this.raw.push(String(event.data));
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

  async until(predicate: (message: ServerMessage) => boolean, timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const found = this.messages.find(predicate);
      if (found) return found;
      await Bun.sleep(25);
    }
    throw new Error(`Timed out; heard ${JSON.stringify(this.messages.map((m) => m.type))}`);
  }

  /** The events heard, as their JSON. */
  events() {
    return this.raw.filter((text) => text.includes('"type":"event"')).join('\n');
  }

  close() {
    this.socket.close();
  }
}

const about = (id: string) => (m: ServerMessage) =>
  m.type === 'event' && JSON.stringify(m.event).includes(id);

describe('live events about a private board', () => {
  test('reach its people and nobody else, events after them still arriving', async () => {
    const world = await privateBoardWorld();
    const { workspace, board, issue, open, owner } = world;
    const outsiders = await Promise.all(
      Object.values(world.outsiders).map((actor) => Listener.open(actor, workspace.id)),
    );
    const insiders = await Promise.all(
      Object.values(world.insiders).map((actor) => Listener.open(actor, workspace.id)),
    );

    // On the private board: a new issue, a change, a comment.
    const filed = await request(`/workspaces/${workspace.id}/projects/${board.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Second secret' },
    });
    expect(filed.statusCode).toBe(201);
    await request(`/workspaces/${workspace.id}/issues/${issue.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { priority: 'HIGH' },
    });
    await request(`/workspaces/${workspace.id}/issues/${issue.id}/comments`, {
      method: 'POST',
      actor: owner,
      payload: { body: 'Said live' },
    });
    // Then something on the public board, which everyone hears last.
    const marker = await request(`/workspaces/${workspace.id}/projects/${open.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Public marker' },
    });
    const markerId = marker.json().issue.id as string;

    for (const listener of insiders) {
      await listener.until(about(markerId));
      expect(listener.events()).toContain(board.id);
      expect(
        listener.messages.some((m) => m.type === 'event' && m.event.type === 'comment.created'),
      ).toBe(true);
    }
    for (const listener of outsiders) {
      // Events reach a socket in order: once the marker is heard, anything
      // about the private board would have been heard before it.
      await listener.until(about(markerId));
      expectNothingOf(world, listener.events(), 'live events');
      expect(
        listener.messages.some((m) => m.type === 'event' && m.event.type === 'comment.created'),
      ).toBe(false);
    }
    for (const listener of [...outsiders, ...insiders]) listener.close();
  });

  test('someone taken off it hears that their boards changed, never which', async () => {
    const world = await privateBoardWorld();
    const { workspace, board, owner } = world;
    const { insider } = world.insiders;
    const { member } = world.outsiders;
    const taken = await Listener.open(insider, workspace.id);
    const bystander = await Listener.open(member, workspace.id);
    const removed = await request(
      `/workspaces/${workspace.id}/projects/${board.id}/people/${insider.id}`,
      { method: 'DELETE', actor: owner },
    );
    expect(removed.statusCode).toBe(200);
    const changed = (m: ServerMessage) => m.type === 'event' && m.event.type === 'boards.changed';
    for (const listener of [taken, bystander]) {
      await listener.until(changed);
      // Neither hears which board, now that neither may read it.
      expectNothingOf(world, listener.events(), 'boards changed');
      expect(listener.events()).not.toContain(board.id);
    }
    taken.close();
    bystander.close();
  });

  test('an admin who joins hears it from then on', async () => {
    const world = await privateBoardWorld();
    const { workspace, board, owner, open } = world;
    const { admin } = world.outsiders;
    const listener = await Listener.open(admin, workspace.id);
    const joined = await request(`/workspaces/${workspace.id}/private-boards/${board.id}/join`, {
      method: 'POST',
      actor: admin,
    });
    expect(joined.statusCode).toBe(200);
    await request(`/workspaces/${workspace.id}/projects/${board.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Heard after joining' },
    });
    await listener.until(about(board.id));
    // The public board is heard as before.
    await request(`/workspaces/${workspace.id}/projects/${open.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Still public' },
    });
    await listener.until(about(open.id));
    listener.close();
  });
});
