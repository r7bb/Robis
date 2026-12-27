import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { notifications } from '@robis/database';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';
import { linkOf } from '@robis/worker/notification-mail';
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
 * Mentions in chat: an @username in a message tells that member, as one in
 * an issue comment or on the feed does, leading to the message in its room.
 * Never the author, never someone outside the workspace, and once per
 * message however often it is edited (an edit tells only the newly named).
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function setUp() {
  const ada = await createActor('Ada');
  const workspace = await createWorkspace(ada);
  const ben = await createActor('Ben');
  const cleo = await createActor('Cleo');
  await addMember(ada, workspace.id, ben, 'MEMBER');
  await addMember(ada, workspace.id, cleo, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  const made = await request(`${ws}/channels`, {
    method: 'POST',
    actor: ada,
    payload: { name: 'ops' },
  });
  const channelId = made.json().channel.id as string;
  const say = async (actor: Actor, body: string) =>
    (
      await request(`${ws}/channels/${channelId}/messages`, {
        method: 'POST',
        actor,
        payload: { body },
      })
    ).json().message as { id: string };
  const mentionsOf = async (actor: Actor) => {
    const { ownerDb: db } = await getHarness();
    const rows = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, actor.id), eq(notifications.kind, 'mention')));
    return rows.map((row) => ({
      ...row,
      payload: JSON.parse(String(row.payload)) as Record<string, unknown>,
    }));
  };
  return { ada, ben, cleo, workspace, ws, channelId, say, mentionsOf };
}

describe('mentions in chat', () => {
  test('a message with @username tells that member, leading to the message in its room', async () => {
    const { ada, ben, channelId, say, mentionsOf } = await setUp();
    const message = await say(ada, `@${ben.username} can you look at the deploy?`);
    const told = await mentionsOf(ben);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ actorId: ada.id, entityType: 'message', entityId: message.id });
    expect(told[0]!.payload).toMatchObject({
      channelId,
      messageId: message.id,
      title: '#ops',
      excerpt: `@${ben.username} can you look at the deploy?`,
    });
  });

  test('never the author, nor someone outside the workspace', async () => {
    const { ada, say, mentionsOf } = await setUp();
    const stranger = await createActor('Stranger');
    await say(ada, `Note to self @${ada.username}, and hello @${stranger.username}`);
    expect(await mentionsOf(ada)).toHaveLength(0);
    expect(await mentionsOf(stranger)).toHaveLength(0);
  });

  test('a name hidden in a link’s address, code or a fence tells nobody; one in the words does', async () => {
    const { ada, ben, say, mentionsOf } = await setUp();
    const name = `@${ben.username}`;
    await say(ada, `[the docs](https://x.example/${name})`);
    await say(ada, `run \`${name}\` first`);
    await say(ada, `look:\n\`\`\`\n${name}\n\`\`\``);
    await say(ada, `[ask ${name}](https://x.example)`);
    expect(await mentionsOf(ben)).toHaveLength(0);

    const shown = await say(ada, `**${name}** can you look?`);
    const told = await mentionsOf(ben);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ entityId: shown.id });
  });

  test('a guest can be named, and anyone who may post can name', async () => {
    const { ada, cleo, say, mentionsOf } = await setUp();
    await say(cleo, `Thanks @${ada.username}`);
    await say(ada, `Welcome @${cleo.username}`);
    expect(await mentionsOf(ada)).toHaveLength(1);
    expect(await mentionsOf(cleo)).toHaveLength(1);
  });

  test('an edit tells only whoever it newly names, and each once', async () => {
    const { ada, ben, cleo, ws, say, mentionsOf } = await setUp();
    const message = await say(ada, `@${ben.username} ping`);
    const edit = (body: string) =>
      request(`${ws}/messages/${message.id}`, { method: 'PATCH', actor: ada, payload: { body } });
    expect((await edit(`@${ben.username} and @${cleo.username} ping`)).statusCode).toBe(200);
    await edit(`@${ben.username} and @${cleo.username} ping again`);
    expect(await mentionsOf(ben)).toHaveLength(1);
    expect(await mentionsOf(cleo)).toHaveLength(1);
  });
});

describe('where a chat mention leads', () => {
  test('the inbox and the mail both open the message in its room', async () => {
    const { ada, ben, workspace, channelId, say, mentionsOf } = await setUp();
    const message = await say(ada, `@${ben.username} look`);
    const [told] = await mentionsOf(ben);
    const room = `/workspaces/${workspace.id}?channel=${channelId}#message-${message.id}`;
    const item = {
      ...told!,
      actorName: 'Ada',
      createdAt: told!.createdAt.toISOString(),
    } as unknown as Parameters<typeof notificationHref>[0];
    expect(notificationHref(item)).toBe(room);
    expect(describeNotification(item)).toMatchObject({ did: 'mentioned you', subject: '#ops' });
    expect(linkOf('https://robis.example', told!, told!.payload)).toBe(
      `https://robis.example${room}`,
    );
  });
});
