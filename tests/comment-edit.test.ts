import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { notifications, users } from '@robis/database';
import { COMMENT_MAX_LENGTH } from '@robis/shared';
import { handlers } from '@robis/worker/handlers';
import { and, eq } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

beforeEach(resetDatabase);
afterAll(closeHarness);

/** A workspace with an issue the member commented on, and the owner there too. */
async function setup() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  const base = `/workspaces/${workspace.id}`;
  const project = await createProject(owner, workspace.id);
  const issue = (
    await request(`${base}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'The lift is stuck' },
    })
  ).json().issue as { id: string };
  const comment = (
    await request(`${base}/issues/${issue.id}/comments`, {
      method: 'POST',
      actor: member,
      payload: { body: 'Engineer booked for Monday' },
    })
  ).json().comment as { id: string; editedAt: string | null };
  return { owner, member, workspace, base, project, issue, comment };
}

const edit = (actor: Actor, base: string, commentId: string, body: unknown) =>
  request(`${base}/comments/${commentId}`, { method: 'PATCH', actor, payload: { body } });

describe('editing your own comment', () => {
  test('the new words are kept, marked as edited, and listed so', async () => {
    const { member, base, issue, comment } = await setup();
    expect(comment.editedAt).toBeNull();

    const edited = await edit(member, base, comment.id, 'Engineer booked for Tuesday');
    expect(edited.statusCode).toBe(200);
    expect(edited.json().comment).toMatchObject({
      id: comment.id,
      body: 'Engineer booked for Tuesday',
      authorName: 'Member',
    });
    expect(edited.json().comment.editedAt).not.toBeNull();

    const listed = (await request(`${base}/issues/${issue.id}/comments`, { actor: member })).json()
      .comments as { body: string; editedAt: string | null }[];
    expect(listed[0]?.body).toBe('Engineer booked for Tuesday');
    expect(listed[0]?.editedAt).not.toBeNull();
  });

  test('someone newly mentioned is told once; nobody hears twice of a mention already made', async () => {
    const { owner, member, base, comment } = await setup();
    const { db } = await getHarness();
    const [ownerRow] = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, owner.id));
    const tell = () => handlers['notify.mentions']!({ commentId: comment.id }, { db });

    await edit(
      member,
      base,
      comment.id,
      `Engineer booked, @${ownerRow!.username} can you let them in?`,
    );
    await tell();
    await edit(
      member,
      base,
      comment.id,
      `Booked for Tuesday, @${ownerRow!.username} can you let them in?`,
    );
    await tell();

    const told = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, owner.id), eq(notifications.kind, 'mention')));
    expect(told).toHaveLength(1);
  });
});

describe('names in a comment', () => {
  test('a name hidden in a link’s address, code or a fence is nobody; one in the words is', async () => {
    const { owner, member, base, issue } = await setup();
    const { db } = await getHarness();
    const [ownerRow] = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, owner.id));
    const name = `@${ownerRow!.username}`;
    const post = async (body: string) =>
      (
        await request(`${base}/issues/${issue.id}/comments`, {
          method: 'POST',
          actor: member,
          payload: { body },
        })
      ).json().comment as { id: string; mentions: unknown[] };

    for (const body of [
      `[notes](https://x.example/${name})`,
      `the \`${name}\` handle`,
      `\`\`\`\n${name}\n\`\`\``,
    ]) {
      const hidden = await post(body);
      expect(hidden.mentions).toEqual([]);
      await handlers['notify.mentions']!({ commentId: hidden.id }, { db });
    }
    const mentionsOfOwner = () =>
      db
        .select()
        .from(notifications)
        .where(and(eq(notifications.userId, owner.id), eq(notifications.kind, 'mention')));
    expect(await mentionsOfOwner()).toHaveLength(0);

    const shown = await post(`> ${name} please check`);
    expect(shown.mentions).toHaveLength(1);
    await handlers['notify.mentions']!({ commentId: shown.id }, { db });
    expect(await mentionsOfOwner()).toHaveLength(1);
  });
});

describe('what is refused', () => {
  test('someone else’s comment, even for the owner: only its author changes its words', async () => {
    const { owner, base, comment } = await setup();
    expect((await edit(owner, base, comment.id, 'Not my words')).statusCode).toBe(403);
  });

  test('nothing left, or more than a comment may hold', async () => {
    const { member, base, comment } = await setup();
    expect((await edit(member, base, comment.id, '   ')).statusCode).toBe(400);
    expect(
      (await edit(member, base, comment.id, 'x'.repeat(COMMENT_MAX_LENGTH + 1))).statusCode,
    ).toBe(400);
  });

  test('a stranger, a bad id or a deleted comment, all as not found', async () => {
    const { member, base, comment } = await setup();
    const stranger = await createActor('Stranger');
    expect((await edit(stranger, base, comment.id, 'Hi')).statusCode).toBe(404);
    expect((await edit(member, base, 'not-an-id', 'Hi')).statusCode).toBe(404);
    await request(`${base}/comments/${comment.id}`, { method: 'DELETE', actor: member });
    expect((await edit(member, base, comment.id, 'Hi')).statusCode).toBe(404);
  });
});

describe('comments counted on the board', () => {
  test('each card says how many comments its issue has; one with none says zero', async () => {
    const { owner, base, project, issue } = await setup();
    await request(`${base}/issues/${issue.id}/comments`, {
      method: 'POST',
      actor: owner,
      payload: { body: 'And another' },
    });
    const quiet = (
      await request(`${base}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title: 'Nobody has said anything' },
      })
    ).json().issue as { id: string };
    const listed = (await request(`${base}/projects/${project.id}/issues`, { actor: owner })).json()
      .issues as { id: string; commentCount: number }[];
    expect(listed.find((i) => i.id === issue.id)?.commentCount).toBe(2);
    expect(listed.find((i) => i.id === quiet.id)?.commentCount).toBe(0);
  });
});
