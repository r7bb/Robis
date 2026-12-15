import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { notifications } from '@robis/database';
import { ASKS_PER_MINUTE } from '@robis/shared';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';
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
 * Asks from chat: a message turned into an ask of one member, who is told
 * and finds it in Needs you until they mark it answered or the asker
 * resolves it. Only the workspace's members see or touch it; a stranger
 * gets 404, as for the room's messages.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Ask = {
  id: string;
  messageId: string;
  askedById: string | null;
  askedByName: string | null;
  askedOfId: string;
  askedOfName: string;
  dueOn: string | null;
  state: 'open' | 'answered' | 'resolved';
  resolvedById: string | null;
};
type Mine = Ask & {
  workspaceId: string;
  workspaceName: string;
  channelName: string;
  excerpt: string;
  replied: boolean;
};

async function setUp() {
  const ada = await createActor('Ada');
  const workspace = await createWorkspace(ada, 'Studio');
  const mia = await createActor('Mia');
  const ben = await createActor('Ben');
  await addMember(ada, workspace.id, mia, 'MEMBER');
  await addMember(ada, workspace.id, ben, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  const made = await request(`${ws}/channels`, {
    method: 'POST',
    actor: ada,
    payload: { name: 'ops' },
  });
  const channelId = made.json().channel.id as string;
  const say = async (actor: Actor, body: string, replyToId?: string) =>
    (
      await request(`${ws}/channels/${channelId}/messages`, {
        method: 'POST',
        actor,
        payload: replyToId ? { body, replyToId } : { body },
      })
    ).json().message as { id: string };
  const ask = (actor: Actor, messageId: string, payload: object, base = ws) =>
    request(`${base}/messages/${messageId}/ask`, { method: 'POST', actor, payload });
  const update = (actor: Actor, askId: string, resolved: boolean, base = ws) =>
    request(`${base}/asks/${askId}`, { method: 'PATCH', actor, payload: { resolved } });
  const mine = async (actor: Actor) => {
    const response = await request('/asks/mine', { actor });
    expect(response.statusCode).toBe(200);
    return response.json().asks as Mine[];
  };
  const history = async (actor: Actor) =>
    (await request(`${ws}/channels/${channelId}/messages`, { actor })).json().messages as {
      id: string;
      ask: Ask | null;
    }[];
  return { ada, mia, ben, workspace, ws, channelId, say, ask, update, mine, history };
}

async function asksTold(actor: Actor) {
  const { ownerDb: db } = await getHarness();
  const rows = await db
    .select()
    .from(notifications)
    .where(and(eq(notifications.userId, actor.id), eq(notifications.kind, 'ask')));
  return rows.map((row) => ({
    ...row,
    payload: JSON.parse(String(row.payload)) as Record<string, unknown>,
  }));
}

describe('asking', () => {
  test('a message asked of a member: they are told, the room shows it, and it waits on them', async () => {
    const { ada, mia, ask, say, mine, history, channelId, workspace } = await setUp();
    const message = await say(ada, `@${mia.username} can you check the deploy before Friday?`);

    const made = await ask(ada, message.id, { askedOfId: mia.id, dueOn: '2026-12-18' });
    expect(made.statusCode).toBe(201);
    const created = made.json().ask as Ask;
    expect(created).toMatchObject({
      messageId: message.id,
      askedById: ada.id,
      askedByName: 'Ada',
      askedOfId: mia.id,
      askedOfName: 'Mia',
      dueOn: '2026-12-18',
      state: 'open',
    });

    // Told once, leading to the message in its room.
    const told = await asksTold(mia);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ actorId: ada.id, entityType: 'message', entityId: message.id });
    expect(told[0]!.payload).toMatchObject({
      channelId,
      messageId: message.id,
      title: '#ops',
      dueOn: '2026-12-18',
    });
    const item = {
      kind: 'ask',
      workspaceId: workspace.id,
      actorName: 'Ada',
      payload: told[0]!.payload as { channelId: string; messageId: string; title: string },
    };
    expect(describeNotification(item)).toMatchObject({ actor: 'Ada', did: 'asked you in' });
    expect(notificationHref(item)).toContain(`#message-${message.id}`);
    expect(await asksTold(ada)).toHaveLength(0);

    // The room shows it on the message, for everyone in it.
    const asked = (await history(ada)).find((m) => m.id === message.id);
    expect(asked?.ask).toMatchObject({ id: created.id, askedOfName: 'Mia', state: 'open' });

    // It waits in Mia's Needs you, and nobody else's.
    const waiting = await mine(mia);
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({
      id: created.id,
      workspaceId: workspace.id,
      workspaceName: 'Studio',
      channelName: 'ops',
      replied: false,
    });
    expect(waiting[0]!.excerpt).toContain('can you check the deploy');
    expect(await mine(ada)).toEqual([]);
  });

  test('a guest may ask, as they chat; the day is optional', async () => {
    const { ben, mia, ask, say } = await setUp();
    const message = await say(ben, 'Who owns the invoices page?');
    const made = await ask(ben, message.id, { askedOfId: mia.id });
    expect(made.statusCode).toBe(201);
    expect((made.json().ask as Ask).dueOn).toBeNull();
  });

  test('never yourself, never someone outside the workspace, and one open ask a message', async () => {
    const { ada, mia, ben, ask, say } = await setUp();
    const stranger = await createActor('Stranger');
    const message = await say(ada, 'Can someone look at this?');

    expect((await ask(ada, message.id, { askedOfId: ada.id })).statusCode).toBe(400);
    expect((await ask(ada, message.id, { askedOfId: stranger.id })).statusCode).toBe(400);
    expect((await ask(ada, message.id, { askedOfId: mia.id, dueOn: 'Friday' })).statusCode).toBe(
      400,
    );
    expect((await ask(ada, message.id, { askedOfId: mia.id })).statusCode).toBe(201);
    const again = await ask(ben, message.id, { askedOfId: ada.id });
    expect(again.statusCode).toBe(409);
    expect(await asksTold(stranger)).toHaveLength(0);
  });

  test('once closed, asking again replaces it and tells the new person', async () => {
    const { ada, mia, ben, ask, update, say, mine } = await setUp();
    const message = await say(ada, 'Is the staging database back?');
    const first = (await ask(ada, message.id, { askedOfId: mia.id })).json().ask as Ask;
    await update(mia, first.id, true);

    const second = await ask(ada, message.id, { askedOfId: ben.id });
    expect(second.statusCode).toBe(201);
    expect((second.json().ask as Ask).askedOfId).toBe(ben.id);
    expect(await asksTold(ben)).toHaveLength(1);
    expect((await mine(ben)).map((a) => a.messageId)).toEqual([message.id]);
  });
});

describe('closing and opening again', () => {
  test('the one asked marks it answered once they replied; it leaves Needs you', async () => {
    const { ada, mia, ask, update, say, mine, history } = await setUp();
    const message = await say(ada, 'Which day works for the review?');
    const made = (await ask(ada, message.id, { askedOfId: mia.id })).json().ask as Ask;

    await say(mia, 'Thursday morning', message.id);
    expect((await mine(mia))[0]!.replied).toBe(true);

    const answered = await update(mia, made.id, true);
    expect(answered.statusCode).toBe(200);
    expect(answered.json().ask).toMatchObject({ state: 'answered', resolvedById: mia.id });
    expect(await mine(mia)).toEqual([]);
    const shown = (await history(ada)).find((m) => m.id === message.id);
    expect(shown?.ask?.state).toBe('answered');

    // A second press changes nothing.
    expect((await update(mia, made.id, true)).json().ask.state).toBe('answered');
  });

  test('the asker resolves it; either of the two opens it again', async () => {
    const { ada, mia, ask, update, say, mine } = await setUp();
    const message = await say(ada, 'Can you send the numbers?');
    const made = (await ask(ada, message.id, { askedOfId: mia.id })).json().ask as Ask;

    const resolved = await update(ada, made.id, true);
    expect(resolved.json().ask).toMatchObject({ state: 'resolved', resolvedById: ada.id });
    expect(await mine(mia)).toEqual([]);

    const reopened = await update(mia, made.id, false);
    expect(reopened.statusCode).toBe(200);
    expect(reopened.json().ask).toMatchObject({ state: 'open', resolvedById: null });
    expect(await mine(mia)).toHaveLength(1);
  });

  test('anyone else in the room sees it but may not close or open it', async () => {
    const { ada, mia, ben, ask, update, say, history } = await setUp();
    const message = await say(ada, 'Can you send the numbers?');
    const made = (await ask(ada, message.id, { askedOfId: mia.id })).json().ask as Ask;

    expect((await history(ben)).find((m) => m.id === message.id)?.ask?.id).toBe(made.id);
    expect((await update(ben, made.id, true)).statusCode).toBe(403);
    await update(ada, made.id, true);
    expect((await update(ben, made.id, false)).statusCode).toBe(403);
  });
});

describe('who may see', () => {
  test('a stranger, or another workspace’s address: not found', async () => {
    const { ada, mia, ask, update, say, ws } = await setUp();
    const message = await say(ada, 'Can you send the numbers?');
    const made = (await ask(ada, message.id, { askedOfId: mia.id })).json().ask as Ask;

    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Elsewhere');
    const elsewhere = `/workspaces/${theirs.id}`;
    expect((await ask(stranger, message.id, { askedOfId: mia.id }, ws)).statusCode).toBe(404);
    expect((await update(stranger, made.id, true, ws)).statusCode).toBe(404);
    // Through a workspace of their own, the ids lead nowhere.
    expect(
      (await ask(stranger, message.id, { askedOfId: stranger.id }, elsewhere)).statusCode,
    ).toBe(404);
    expect((await update(stranger, made.id, true, elsewhere)).statusCode).toBe(404);
    expect((await update(stranger, 'not-an-ask', true, elsewhere)).statusCode).toBe(404);
    // And nothing of it waits on them.
    expect((await request('/asks/mine', { actor: stranger })).json().asks).toEqual([]);
  });

  test('someone who has left the workspace no longer finds its asks waiting', async () => {
    const { ada, mia, ask, say, mine, ws } = await setUp();
    const message = await say(ada, 'Can you send the numbers?');
    await ask(ada, message.id, { askedOfId: mia.id });
    expect(await mine(mia)).toHaveLength(1);

    const removed = await request(`${ws}/members/${mia.id}`, { method: 'DELETE', actor: ada });
    expect(removed.statusCode).toBeLessThan(300);
    expect(await mine(mia)).toEqual([]);
  });

  test(`asking and closing are limited to ${ASKS_PER_MINUTE} a minute`, async () => {
    const { ada, mia, ask, update, say } = await setUp();
    const message = await say(ada, 'Can you send the numbers?');
    const made = (await ask(ada, message.id, { askedOfId: mia.id })).json().ask as Ask;
    const statuses: number[] = [];
    for (let n = 0; n < ASKS_PER_MINUTE; n++) {
      statuses.push((await update(ada, made.id, n % 2 === 0)).statusCode);
    }
    expect(statuses.slice(0, ASKS_PER_MINUTE - 1).every((status) => status === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });
});
