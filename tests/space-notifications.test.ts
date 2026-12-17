import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';
import { handlers } from '@robis/worker/handlers';
import { Runner } from '@robis/worker/runner';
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
 * Spaces tell people (C3): whoever asked hears of each reply, whoever is
 * replied to hears too, whoever answered hears once their reply is marked,
 * and nobody hears of what they did themselves.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Item = {
  kind: string;
  workspaceId: string | null;
  actorName: string | null;
  payload: Record<string, string>;
};

async function team() {
  const asker = await createActor('Asker');
  const helper = await createActor('Helper');
  const third = await createActor('Third');
  const workspace = await createWorkspace(asker);
  await addMember(asker, workspace.id, helper, 'MEMBER');
  await addMember(asker, workspace.id, third, 'GUEST');
  return { asker, helper, third, ws: `/workspaces/${workspace.id}`, workspaceId: workspace.id };
}

async function post<T>(actor: Actor, url: string, payload: unknown, key: string) {
  const response = await request(url, { method: 'POST', actor, payload });
  if (response.statusCode !== 201) throw new Error(`${url}: ${response.statusCode}`);
  return response.json()[key] as T & { id: string };
}

async function question(asker: Actor, ws: string) {
  const space = await post(asker, `${ws}/spaces`, { name: 'Help desk' }, 'space');
  return post(
    asker,
    `${ws}/spaces/${space.id}/threads`,
    { kind: 'question', title: 'VPN drops at noon', body: 'Every day.' },
    'thread',
  );
}

const reply = (actor: Actor, ws: string, threadId: string, body: string, parentId?: string) =>
  post(actor, `${ws}/space-threads/${threadId}/replies`, { body, parentId }, 'reply');

const mark = (actor: Actor, ws: string, threadId: string, replyId: string | null) =>
  request(`${ws}/space-threads/${threadId}/answer`, {
    method: 'PUT',
    actor,
    payload: { replyId },
  });

async function runJobs() {
  const { workerDb } = await getHarness();
  await new Runner({ db: workerDb, handlers }).tick();
}

const inbox = async (actor: Actor) =>
  (await request('/notifications', { actor })).json().notifications as Item[];

describe('replies in spaces', () => {
  test('whoever asked hears of a reply, with where it leads', async () => {
    const { asker, helper, ws, workspaceId } = await team();
    const asked = await question(asker, ws);
    const answer = await reply(helper, ws, asked.id, 'Turn off the noon backup.');
    await runJobs();

    const [item, ...rest] = await inbox(asker);
    expect(rest).toEqual([]);
    expect(item).toMatchObject({
      kind: 'space_reply',
      actorName: 'Helper',
      payload: { threadId: asked.id, replyId: answer.id, title: 'VPN drops at noon' },
    });
    expect(describeNotification(item!)).toEqual({
      actor: 'Helper',
      did: 'replied in',
      subject: 'VPN drops at noon',
      body: 'Turn off the noon backup.',
    });
    expect(notificationHref(item!)).toBe(
      `/workspaces/${workspaceId}/spaces/threads/${asked.id}#reply-${answer.id}`,
    );
    expect(await inbox(helper)).toEqual([]);
  });

  test('a reply to a reply tells both its author and whoever asked, once each', async () => {
    const { asker, helper, third, ws } = await team();
    const asked = await question(asker, ws);
    const first = await reply(helper, ws, asked.id, 'Is it the backup?');
    await reply(third, ws, asked.id, 'Yes, it is the backup.', first.id);
    await runJobs();
    await runJobs();

    expect((await inbox(helper)).map((n) => n.kind)).toEqual(['space_reply']);
    expect((await inbox(asker)).map((n) => n.kind)).toEqual(['space_reply', 'space_reply']);
    expect(await inbox(third)).toEqual([]);
  });

  test('replying in your own thread tells no one', async () => {
    const { asker, ws } = await team();
    const asked = await question(asker, ws);
    await reply(asker, ws, asked.id, 'Adding: also at midnight.');
    await runJobs();
    expect(await inbox(asker)).toEqual([]);
  });

  test('a reply taken down before the job runs tells no one', async () => {
    const { asker, helper, ws } = await team();
    const asked = await question(asker, ws);
    const gone = await reply(helper, ws, asked.id, 'Oops, wrong thread.');
    const removed = await request(`${ws}/space-replies/${gone.id}`, {
      method: 'DELETE',
      actor: helper,
    });
    expect(removed.statusCode).toBe(204);
    await runJobs();
    expect(await inbox(asker)).toEqual([]);
  });

  test('turned off, a space reply makes nothing', async () => {
    const { asker, helper, ws } = await team();
    for (const channel of ['in_app', 'email', 'push']) {
      const set = await request('/me/notification-settings', {
        method: 'PUT',
        actor: asker,
        payload: { kind: 'space_reply', channel, enabled: false },
      });
      expect(set.statusCode).toBe(200);
    }
    const asked = await question(asker, ws);
    await reply(helper, ws, asked.id, 'Turn off the noon backup.');
    await runJobs();
    expect(await inbox(asker)).toEqual([]);
  });
});

describe('mentions in replies', () => {
  test('someone a reply names hears of it as a mention, leading to the reply', async () => {
    const { asker, helper, third, ws, workspaceId } = await team();
    const asked = await question(asker, ws);
    const named = await reply(helper, ws, asked.id, `@${third.username} knows the VPN well`);
    await runJobs();

    const [item, ...rest] = await inbox(third);
    expect(rest).toEqual([]);
    expect(item).toMatchObject({
      kind: 'mention',
      actorName: 'Helper',
      payload: { threadId: asked.id, replyId: named.id, title: 'VPN drops at noon' },
    });
    expect(describeNotification(item!)).toMatchObject({
      did: 'mentioned you',
      subject: 'VPN drops at noon',
    });
    expect(notificationHref(item!)).toBe(
      `/workspaces/${workspaceId}/spaces/threads/${asked.id}#reply-${named.id}`,
    );
    // Whoever asked still hears of the reply, as a reply.
    expect((await inbox(asker)).map((n) => n.kind)).toEqual(['space_reply']);
  });

  test('whoever asked, named in a reply, hears once, as the mention', async () => {
    const { asker, helper, ws } = await team();
    const asked = await question(asker, ws);
    await reply(helper, ws, asked.id, `@${asker.username} is it every day?`);
    await runJobs();
    expect((await inbox(asker)).map((n) => n.kind)).toEqual(['mention']);
  });

  test('a mention is told once, even when the job runs again', async () => {
    const { asker, helper, third, ws } = await team();
    const asked = await question(asker, ws);
    const named = await reply(helper, ws, asked.id, `@${third.username} knows the VPN well`);
    await runJobs();
    const { workerDb } = await getHarness();
    // Run again as a redelivered job would, straight through the handler.
    await handlers['notify.space']!(
      { replyId: named.id, event: 'reply', actorId: helper.id },
      { db: workerDb },
    );
    expect((await inbox(third)).map((n) => n.kind)).toEqual(['mention']);
  });

  test('naming yourself or someone outside the workspace tells no one', async () => {
    const { asker, helper, ws } = await team();
    const stranger = await createActor('Stranger');
    const asked = await question(asker, ws);
    await reply(helper, ws, asked.id, `@${helper.username} and @${stranger.username} agree`);
    await runJobs();
    expect(await inbox(helper)).toEqual([]);
    expect(await inbox(stranger)).toEqual([]);
  });

  test('with mention notices off, whoever asked still hears of the reply', async () => {
    const { asker, helper, ws } = await team();
    for (const channel of ['in_app', 'email', 'push']) {
      await request('/me/notification-settings', {
        method: 'PUT',
        actor: asker,
        payload: { kind: 'mention', channel, enabled: false },
      });
    }
    const asked = await question(asker, ws);
    await reply(helper, ws, asked.id, `@${asker.username} is it every day?`);
    await runJobs();
    expect((await inbox(asker)).map((n) => n.kind)).toEqual(['space_reply']);
  });
});

describe('mentions in a new thread', () => {
  async function asking(asker: Actor, ws: string, body: string) {
    const space = await post(asker, `${ws}/spaces`, { name: 'Help desk' }, 'space');
    return post(
      asker,
      `${ws}/spaces/${space.id}/threads`,
      { kind: 'question', title: 'Who runs the VPN?', body },
      'thread',
    );
  }

  test('someone a new thread names hears of it, leading to the thread', async () => {
    const { asker, helper, workspaceId, ws } = await team();
    const asked = await asking(asker, ws, `@${helper.username} would you know?`);

    const [item, ...rest] = await inbox(helper);
    expect(rest).toEqual([]);
    expect(item).toMatchObject({
      kind: 'mention',
      actorName: 'Asker',
      payload: { threadId: asked.id, title: 'Who runs the VPN?' },
    });
    expect(notificationHref(item!)).toBe(`/workspaces/${workspaceId}/spaces/threads/${asked.id}`);
  });

  test('naming yourself or someone outside the workspace in a thread tells no one', async () => {
    const { asker, ws } = await team();
    const stranger = await createActor('Stranger');
    await asking(asker, ws, `@${asker.username} and @${stranger.username}, any ideas?`);
    expect(await inbox(asker)).toEqual([]);
    expect(await inbox(stranger)).toEqual([]);
  });
});

describe('mentions added by an edit', () => {
  test('a reply edited to name someone tells them once; others hear nothing again', async () => {
    const { asker, helper, third, ws } = await team();
    const asked = await question(asker, ws);
    const first = await reply(helper, ws, asked.id, 'Is it the backup?');
    await runJobs();
    const edit = (body: string) =>
      request(`${ws}/space-replies/${first.id}`, {
        method: 'PATCH',
        actor: helper,
        payload: { body },
      });
    expect((await edit(`Is it the backup? @${third.username} would know`)).statusCode).toBe(200);
    await runJobs();
    expect((await edit(`Is it the backup, @${third.username}?`)).statusCode).toBe(200);
    await runJobs();

    expect((await inbox(third)).map((n) => n.kind)).toEqual(['mention']);
    expect((await inbox(asker)).map((n) => n.kind)).toEqual(['space_reply']);
    expect(await inbox(helper)).toEqual([]);
  });

  test('a thread edited to name someone tells them once', async () => {
    const { asker, third, ws } = await team();
    const asked = await question(asker, ws);
    const edit = (body: string) =>
      request(`${ws}/space-threads/${asked.id}`, {
        method: 'PATCH',
        actor: asker,
        payload: { body },
      });
    expect((await edit(`Every day. @${third.username} seen this?`)).statusCode).toBe(200);
    expect((await edit(`Every day at noon. @${third.username} seen this?`)).statusCode).toBe(200);
    await runJobs();
    const items = await inbox(third);
    expect(items.map((n) => n.kind)).toEqual(['mention']);
    expect(items[0]?.payload).toMatchObject({ threadId: asked.id });
  });
});

describe('following a thread', () => {
  const follow = (actor: Actor, ws: string, threadId: string, on = true) =>
    request(`${ws}/space-threads/${threadId}/follow`, { method: on ? 'PUT' : 'DELETE', actor });
  const following = async (actor: Actor, ws: string, threadId: string) =>
    (await request(`${ws}/space-threads/${threadId}`, { actor })).json<{
      thread: { followingThread: boolean };
    }>().thread.followingThread;

  test('a follower hears of each new reply, once, and not of their own', async () => {
    const { asker, helper, third, ws } = await team();
    const asked = await question(asker, ws);
    expect(await following(third, ws, asked.id)).toBe(false);
    expect((await follow(third, ws, asked.id)).statusCode).toBe(204);
    expect((await follow(third, ws, asked.id)).statusCode).toBe(204);
    expect(await following(third, ws, asked.id)).toBe(true);

    await reply(helper, ws, asked.id, 'Turn off the noon backup.');
    await reply(third, ws, asked.id, 'That fixed it for me too.');
    await runJobs();
    await runJobs();

    const items = await inbox(third);
    expect(items.map((n) => n.kind)).toEqual(['space_reply']);
    expect(items[0]?.actorName).toBe('Helper');
  });

  test('unfollowed, the replies stop', async () => {
    const { asker, helper, third, ws } = await team();
    const asked = await question(asker, ws);
    await follow(third, ws, asked.id);
    expect((await follow(third, ws, asked.id, false)).statusCode).toBe(204);
    expect(await following(third, ws, asked.id)).toBe(false);
    await reply(helper, ws, asked.id, 'Turn off the noon backup.');
    await runJobs();
    expect(await inbox(third)).toEqual([]);
  });

  test('an edit tells a later follower nothing about an old reply', async () => {
    const { asker, helper, third, ws } = await team();
    const asked = await question(asker, ws);
    const old = await reply(helper, ws, asked.id, 'Turn off the backup.');
    await runJobs();
    await follow(third, ws, asked.id);
    await request(`${ws}/space-replies/${old.id}`, {
      method: 'PATCH',
      actor: helper,
      payload: { body: 'Turn off the noon backup.' },
    });
    await runJobs();
    expect(await inbox(third)).toEqual([]);
  });

  test('replying follows a thread, so the next reply tells you', async () => {
    const { asker, helper, third, ws } = await team();
    const asked = await question(asker, ws);
    expect(await following(asker, ws, asked.id)).toBe(true);
    await reply(helper, ws, asked.id, 'Turn off the noon backup.');
    expect(await following(helper, ws, asked.id)).toBe(true);
    await runJobs();
    await reply(third, ws, asked.id, 'Same here, and the backup was it.');
    await runJobs();
    const items = await inbox(helper);
    expect(items.map((n) => n.kind)).toEqual(['space_reply']);
    expect(items[0]?.actorName).toBe('Third');
  });

  test('pressing Follow again keeps news already on its way', async () => {
    const { asker, helper, third, ws } = await team();
    const asked = await question(asker, ws);
    await follow(third, ws, asked.id);
    await reply(helper, ws, asked.id, 'Turn off the noon backup.');
    await follow(third, ws, asked.id);
    await runJobs();
    expect((await inbox(third)).map((n) => n.kind)).toEqual(['space_reply']);
  });

  test('unfollowing is kept: a later reply does not follow again', async () => {
    const { asker, helper, third, ws } = await team();
    const asked = await question(asker, ws);
    await follow(helper, ws, asked.id, false);
    await reply(helper, ws, asked.id, 'Turn off the noon backup.');
    expect(await following(helper, ws, asked.id)).toBe(false);
    await reply(third, ws, asked.id, 'Same here.');
    await runJobs();
    expect(await inbox(helper)).toEqual([]);
  });

  test('whoever asked can stop hearing, and follow again', async () => {
    const { asker, helper, ws } = await team();
    const asked = await question(asker, ws);
    await follow(asker, ws, asked.id, false);
    expect(await following(asker, ws, asked.id)).toBe(false);
    await reply(helper, ws, asked.id, 'Turn off the noon backup.');
    await runJobs();
    expect(await inbox(asker)).toEqual([]);
    await follow(asker, ws, asked.id);
    await reply(helper, ws, asked.id, 'Or move it to one o clock.');
    await runJobs();
    expect((await inbox(asker)).map((n) => n.kind)).toEqual(['space_reply']);
  });

  test('nobody outside the workspace follows', async () => {
    const { asker, ws } = await team();
    const asked = await question(asker, ws);
    const stranger = await createActor('Stranger');
    expect((await follow(stranger, ws, asked.id)).statusCode).toBe(404);
    expect((await follow(asker, ws, 'not-a-thread')).statusCode).toBe(404);
  });
});

describe('asked before', () => {
  async function twoQuestions(asker: Actor, helper: Actor, ws: string) {
    const space = await post(asker, `${ws}/spaces`, { name: 'Help desk' }, 'space');
    const ask = (actor: Actor, title: string) =>
      post(
        actor,
        `${ws}/spaces/${space.id}/threads`,
        { kind: 'question', title, body: 'Why?' },
        'thread',
      );
    const first = await ask(asker, 'VPN drops at noon');
    const again = await ask(helper, 'VPN cuts out at lunch');
    return { first, again };
  }
  const markAsked = (actor: Actor, ws: string, threadId: string, of: string | null) =>
    request(`${ws}/space-threads/${threadId}/duplicate`, {
      method: of ? 'PUT' : 'DELETE',
      actor,
      ...(of ? { payload: { of } } : {}),
    });

  test('whoever asked hears once when an admin marks it, with where it was first asked', async () => {
    const { asker, helper, ws, workspaceId } = await team();
    const { first, again } = await twoQuestions(asker, helper, ws);
    expect((await markAsked(asker, ws, again.id, first.id)).statusCode).toBe(200);
    await runJobs();
    // Unmarked and marked again at the same first thread: still one notice.
    await markAsked(asker, ws, again.id, null);
    await markAsked(asker, ws, again.id, first.id);
    await runJobs();

    const items = await inbox(helper);
    expect(items.map((n) => n.kind)).toEqual(['space_duplicate']);
    const [item] = items as [Item];
    expect(item.payload).toMatchObject({ threadId: again.id, title: 'VPN cuts out at lunch' });
    expect(describeNotification(item)).toMatchObject({
      actor: 'Asker',
      did: 'marked as asked before',
      subject: 'VPN cuts out at lunch',
      body: 'First asked in VPN drops at noon',
    });
    expect(notificationHref(item)).toBe(`/workspaces/${workspaceId}/spaces/threads/${again.id}`);
  });

  test('marking your own question tells nobody', async () => {
    const { asker, helper, ws } = await team();
    const { first, again } = await twoQuestions(asker, helper, ws);
    expect((await markAsked(helper, ws, again.id, first.id)).statusCode).toBe(200);
    await runJobs();
    expect(await inbox(helper)).toEqual([]);
    expect(await inbox(asker)).toEqual([]);
  });

  test('unmarked before the notice goes, nothing is said', async () => {
    const { asker, helper, ws } = await team();
    const { first, again } = await twoQuestions(asker, helper, ws);
    await markAsked(asker, ws, again.id, first.id);
    await markAsked(asker, ws, again.id, null);
    await runJobs();
    expect(await inbox(helper)).toEqual([]);
  });
});

describe('answers marked', () => {
  test('whoever answered hears once, however often it is marked again', async () => {
    const { asker, helper, ws } = await team();
    const asked = await question(asker, ws);
    const answer = await reply(helper, ws, asked.id, 'Turn off the noon backup.');
    await runJobs();

    expect((await mark(asker, ws, asked.id, answer.id)).statusCode).toBe(200);
    await mark(asker, ws, asked.id, null);
    await mark(asker, ws, asked.id, answer.id);
    await runJobs();

    const items = await inbox(helper);
    expect(items.map((n) => n.kind)).toEqual(['space_answer']);
    expect(describeNotification(items[0]!)).toMatchObject({
      did: 'marked your reply as the answer to',
      subject: 'VPN drops at noon',
    });
  });

  test('unmarked before the job runs, an answer tells no one', async () => {
    const { asker, helper, ws } = await team();
    const asked = await question(asker, ws);
    const answer = await reply(helper, ws, asked.id, 'Turn off the noon backup.');
    await runJobs();
    await mark(asker, ws, asked.id, answer.id);
    await mark(asker, ws, asked.id, null);
    await runJobs();
    expect(await inbox(helper)).toEqual([]);
  });

  test('marking your own reply as the answer tells no one', async () => {
    const { asker, ws } = await team();
    const asked = await question(asker, ws);
    const mine = await reply(asker, ws, asked.id, 'Fixed it myself: the backup.');
    await mark(asker, ws, asked.id, mine.id);
    await runJobs();
    expect(await inbox(asker)).toEqual([]);
  });
});
