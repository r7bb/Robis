import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { answerReminders, jobs, messages, NO_ANSWER_JOB } from '@robis/database';
import { ANSWER_REMINDERS_WAITING_MAX } from '@robis/shared';
import { notificationHref } from '@robis/web/lib/notification-text.ts';
import { handlers } from '@robis/worker/handlers';
import { Runner } from '@robis/worker/runner';
import { eq } from 'drizzle-orm';
import { directWorkspace, joined, say, startWith, turnOnDirect } from './direct-harness.ts';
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
 * Remind me if no one answers: set on your own message in a room or a
 * direct conversation, seen and cancelled by you alone; an answer from
 * anyone else first and it quietly goes; otherwise, at its time, exactly
 * one notice leading back to the message.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Reminder = { id: string; place: string; messageId: string; dueAt: string };
type Item = {
  kind: string;
  workspaceId: string | null;
  actorName: string | null;
  payload: Record<string, string>;
};

const roomRemind = (actor: Actor, ws: string, messageId: string, after = 'hour') =>
  request(`${ws}/messages/${messageId}/answer-reminder`, {
    method: 'POST',
    actor,
    payload: { after, timeZone: 'Europe/London' },
  });

const directRemind = (actor: Actor, ws: string, messageId: string, after = 'hour') =>
  request(`${ws}/direct-messages/${messageId}/answer-reminder`, {
    method: 'POST',
    actor,
    payload: { after },
  });

async function waiting(actor: Actor, ws: string): Promise<Reminder[]> {
  const response = await request(`${ws}/answer-reminders`, { actor });
  expect(response.statusCode).toBe(200);
  return response.json().reminders as Reminder[];
}

async function notices(actor: Actor): Promise<Item[]> {
  const listed = (await request('/notifications', { actor })).json().notifications as Item[];
  return listed.filter((item) => item.kind === 'no_answer');
}

/** Bring every reminder's time, and its job's, to now, then run the worker. */
async function timeComes() {
  const { ownerDb, workerDb } = await getHarness();
  const past = new Date(Date.now() - 1000);
  await ownerDb.update(answerReminders).set({ dueAt: past });
  await ownerDb.update(jobs).set({ runAt: past }).where(eq(jobs.kind, NO_ANSWER_JOB));
  await new Runner({ db: workerDb, handlers }).tick();
}

async function room() {
  const owner = await createActor('Owner');
  const ana = await createActor('Ana');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, ana, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const made = await request(`${ws}/channels`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'design' },
  });
  const channelId = made.json().channel.id as string;
  const post = async (actor: Actor, body: string, replyToId?: string) => {
    const response = await request(`${ws}/channels/${channelId}/messages`, {
      method: 'POST',
      actor,
      payload: replyToId ? { body, replyToId } : { body },
    });
    expect(response.statusCode).toBe(201);
    return response.json().message as { id: string };
  };
  return { owner, ana, workspaceId: workspace.id, ws, channelId, post };
}

describe('in a room', () => {
  test('the author sets one, sees it, and is told once when nobody answers', async () => {
    const { owner, ws, workspaceId, channelId, post } = await room();
    const message = await post(owner, 'Can someone review the new icons?');
    // Their own follow-up is not an answer.
    await post(owner, 'Mostly the toolbar ones');

    const before = Date.now();
    const set = await roomRemind(owner, ws, message.id, 'three_hours');
    expect(set.statusCode).toBe(201);
    const { reminder } = set.json() as { reminder: Reminder };
    expect(reminder).toMatchObject({ place: 'room', messageId: message.id });
    const due = new Date(reminder.dueAt).getTime();
    expect(due).toBeGreaterThanOrEqual(before + 3 * 3_600_000 - 1000);
    expect(due).toBeLessThanOrEqual(Date.now() + 3 * 3_600_000 + 1000);
    expect(await waiting(owner, ws)).toHaveLength(1);

    await timeComes();
    await timeComes();
    const told = await notices(owner);
    expect(told).toHaveLength(1);
    expect(told[0]!.payload).toMatchObject({ channelId, messageId: message.id, title: '#design' });
    expect(notificationHref(told[0]!)).toBe(
      `/workspaces/${workspaceId}?channel=${channelId}#message-${message.id}`,
    );
    // Fired, it is no longer waiting.
    expect(await waiting(owner, ws)).toHaveLength(0);
  });

  test('a later message by someone else quietly cancels it', async () => {
    const { owner, ana, ws, post } = await room();
    const message = await post(owner, 'Anyone free for a pairing session?');
    expect((await roomRemind(owner, ws, message.id)).statusCode).toBe(201);

    await post(ana, 'Me, after lunch');
    expect(await waiting(owner, ws)).toHaveLength(0);
    await timeComes();
    expect(await notices(owner)).toHaveLength(0);
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(answerReminders)).toHaveLength(0);
  });

  test('a reply quoting it cancels it too', async () => {
    const { owner, ana, ws, post } = await room();
    const message = await post(owner, 'Which font did we settle on?');
    expect((await roomRemind(owner, ws, message.id)).statusCode).toBe(201);
    await post(ana, 'The serif one', message.id);
    await timeComes();
    expect(await notices(owner)).toHaveLength(0);
  });

  test('a message already answered is refused', async () => {
    const { owner, ana, ws, post } = await room();
    const message = await post(owner, 'Ship it today?');
    await post(ana, 'Yes');
    const refused = await roomRemind(owner, ws, message.id);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('already_answered');
  });

  test('only the author may set one, and nobody else sees or cancels it', async () => {
    const { owner, ana, ws, post } = await room();
    const message = await post(owner, 'Thoughts on the roadmap?');
    expect((await roomRemind(ana, ws, message.id)).statusCode).toBe(403);

    const { reminder } = (await roomRemind(owner, ws, message.id)).json() as {
      reminder: Reminder;
    };
    expect(await waiting(ana, ws)).toHaveLength(0);
    const cancel = await request(`${ws}/answer-reminders/${reminder.id}`, {
      method: 'DELETE',
      actor: ana,
    });
    expect(cancel.statusCode).toBe(404);
    expect(await waiting(owner, ws)).toHaveLength(1);
  });

  test('a stranger to the workspace finds nothing', async () => {
    const { owner, ws, post } = await room();
    const message = await post(owner, 'Hello');
    const stranger = await createActor('Stranger');
    await createWorkspace(stranger, 'Elsewhere');
    expect((await roomRemind(stranger, ws, message.id)).statusCode).toBe(404);
    expect((await request(`${ws}/answer-reminders`, { actor: stranger })).statusCode).toBe(404);
  });

  test('the author cancels it, and is never told', async () => {
    const { owner, ws, post } = await room();
    const message = await post(owner, 'Release notes are up');
    const { reminder } = (await roomRemind(owner, ws, message.id)).json() as {
      reminder: Reminder;
    };
    const cancel = await request(`${ws}/answer-reminders/${reminder.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(cancel.statusCode).toBe(200);
    expect(await waiting(owner, ws)).toHaveLength(0);
    await timeComes();
    expect(await notices(owner)).toHaveLength(0);
  });

  test('set again, it replaces the first, and tells once', async () => {
    const { owner, ws, post } = await room();
    const message = await post(owner, 'Standup moved to 10');
    expect((await roomRemind(owner, ws, message.id, 'hour')).statusCode).toBe(201);
    expect((await roomRemind(owner, ws, message.id, 'tomorrow')).statusCode).toBe(201);
    expect(await waiting(owner, ws)).toHaveLength(1);
    await timeComes();
    expect(await notices(owner)).toHaveLength(1);
  });

  test('the cap counts only reminders still waiting, so answered ones never block a new one', async () => {
    const { owner, ana, ws, workspaceId, channelId, post } = await room();
    const { ownerDb } = await getHarness();
    const twoHoursAgo = new Date(Date.now() - 2 * 3_600_000);
    const old = await ownerDb
      .insert(messages)
      .values(
        Array.from({ length: ANSWER_REMINDERS_WAITING_MAX }, (_, n) => ({
          workspaceId,
          channelId,
          authorId: owner.id,
          body: `Question ${n}`,
          createdAt: twoHoursAgo,
        })),
      )
      .returning({ id: messages.id });
    await ownerDb.insert(answerReminders).values(
      old.map((message) => ({
        workspaceId,
        userId: owner.id,
        messageId: message.id,
        dueAt: new Date(Date.now() + 3_600_000),
      })),
    );
    const fresh = await post(owner, 'One more question');
    const full = await roomRemind(owner, ws, fresh.id);
    expect(full.statusCode).toBe(409);
    expect(full.json().error).toBe('too_many');

    // Ana answers the older ones, before the newest was written.
    await ownerDb.insert(messages).values({
      workspaceId,
      channelId,
      authorId: ana.id,
      body: 'Answers to all of those',
      createdAt: new Date(Date.now() - 3_600_000),
    });
    expect(await waiting(owner, ws)).toHaveLength(0);
    expect((await roomRemind(owner, ws, fresh.id)).statusCode).toBe(201);
  });

  test('a choice it does not know, or a zone it does not know, is refused', async () => {
    const { owner, ws, post } = await room();
    const message = await post(owner, 'Hi');
    expect((await roomRemind(owner, ws, message.id, 'next_year')).statusCode).toBe(400);
    const badZone = await request(`${ws}/messages/${message.id}/answer-reminder`, {
      method: 'POST',
      actor: owner,
      payload: { after: 'tomorrow', timeZone: 'Mars/Olympus' },
    });
    expect(badZone.statusCode).toBe(400);
  });
});

describe('in a direct conversation', () => {
  test('the author is told once, led to the message, never shown its words', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const ws = `/workspaces/${workspace.id}`;
    const conversationId = await startWith(sam, workspace.id, ana);
    const message = await say(sam, workspace.id, conversationId, 'Did the contract arrive?');

    expect((await directRemind(sam, ws, message.id)).statusCode).toBe(201);
    expect(await waiting(sam, ws)).toEqual([
      expect.objectContaining({ place: 'direct', messageId: message.id }),
    ]);

    await timeComes();
    const told = await notices(sam);
    expect(told).toHaveLength(1);
    expect(told[0]!.payload).toEqual({ conversationId, messageId: message.id, title: 'Ana' });
    expect(notificationHref(told[0]!)).toBe(
      `${ws}/direct?c=${conversationId}#message-${message.id}`,
    );
  });

  test('an answer from the other side cancels it', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const ws = `/workspaces/${workspace.id}`;
    const conversationId = await startWith(sam, workspace.id, ana);
    const message = await say(sam, workspace.id, conversationId, 'Lunch?');
    expect((await directRemind(sam, ws, message.id)).statusCode).toBe(201);
    await say(ana, workspace.id, conversationId, 'Sure');
    expect(await waiting(sam, ws)).toHaveLength(0);
    await timeComes();
    expect(await notices(sam)).toHaveLength(0);
  });

  test('nobody outside it, and nobody but its author inside it, may set one', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const ws = `/workspaces/${workspace.id}`;
    const conversationId = await startWith(sam, workspace.id, ana);
    const message = await say(sam, workspace.id, conversationId, 'Private plans');
    const admin = await joined(owner, workspace.id, 'Admin', 'ADMIN');

    // The other participant, an admin, the owner: all the same 404.
    for (const actor of [ana, admin, owner]) {
      expect((await directRemind(actor, ws, message.id)).statusCode).toBe(404);
    }
    // And a room's route does not reach a direct message.
    expect((await roomRemind(sam, ws, message.id)).statusCode).toBe(404);
  });

  test('with direct messages turned off, the route is not there', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const ws = `/workspaces/${workspace.id}`;
    const conversationId = await startWith(sam, workspace.id, ana);
    const message = await say(sam, workspace.id, conversationId, 'Still there?');
    await turnOnDirect(owner, workspace.id, false);
    expect((await directRemind(sam, ws, message.id)).statusCode).toBe(404);
  });

  test('one set before direct messages were turned off tells nothing', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const ws = `/workspaces/${workspace.id}`;
    const conversationId = await startWith(sam, workspace.id, ana);
    const message = await say(sam, workspace.id, conversationId, 'Ping');
    expect((await directRemind(sam, ws, message.id)).statusCode).toBe(201);
    await turnOnDirect(owner, workspace.id, false);
    await timeComes();
    expect(await notices(sam)).toHaveLength(0);
  });
});
