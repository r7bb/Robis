import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, documentWatchers } from '@robis/database';
import { handlers } from '@robis/worker/handlers';
import { Runner } from '@robis/worker/runner';
import { eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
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
 * Comments on documents, and following them: anyone who may read a
 * document reads its thread; whoever may comment on an issue (a guest
 * too) may comment here; only its author changes a comment's words; its
 * author or an admin deletes it; another workspace sees and touches
 * nothing. Followers hear of each new comment, never their own, and stop
 * hearing once they unfollow.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Comment = {
  id: string;
  documentId: string;
  body: string;
  editedAt: string | null;
  authorId: string;
  authorName: string;
  mentions: { handle: string; userId: string; username: string }[];
};

type Item = { kind: string; entityId: string | null; payload: Record<string, string> };

async function team() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  const made = await request(`${ws}/documents`, {
    method: 'POST',
    actor: owner,
    payload: { title: 'Launch plan' },
  });
  expect(made.statusCode).toBe(201);
  const document = made.json().document as { id: string };
  const thread = `${ws}/documents/${document.id}/comments`;
  const follow = `${ws}/documents/${document.id}/follow`;
  return { owner, member, guest, workspace, ws, document, thread, follow };
}

async function comment(actor: Actor, thread: string, body: string) {
  const answer = await request(thread, { method: 'POST', actor, payload: { body } });
  expect(answer.statusCode).toBe(201);
  return answer.json<{ comment: Comment }>().comment;
}

const listOf = async (actor: Actor, thread: string) =>
  (await request(thread, { actor })).json<{ comments: Comment[] }>().comments;

async function runJobs() {
  const { workerDb } = await getHarness();
  const runner = new Runner({ db: workerDb, handlers });
  await runner.tick();
  await runner.tick();
}

const told = async (actor: Actor, kind: string) =>
  ((await request('/notifications', { actor })).json().notifications as Item[]).filter(
    (n) => n.kind === kind,
  );

async function trailOf(workspaceId: string) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({ type: auditEvents.eventType, payload: auditEvents.payload })
    .from(auditEvents)
    .where(eq(auditEvents.workspaceId, workspaceId));
}

describe('comments on a document', () => {
  test('add, list, edit and delete your own; the trail names the document, never the words', async () => {
    const { member, workspace, ws, document, thread } = await team();

    const first = await comment(member, thread, '  Ship it on Friday  ');
    expect(first).toMatchObject({
      documentId: document.id,
      body: 'Ship it on Friday',
      editedAt: null,
      authorId: member.id,
      authorName: member.name,
      mentions: [],
    });
    const second = await comment(member, thread, 'Second thought');
    expect((await listOf(member, thread)).map((c) => c.id)).toEqual([first.id, second.id]);

    const edited = await request(`${ws}/document-comments/${first.id}`, {
      method: 'PATCH',
      actor: member,
      payload: { body: 'Ship it on Monday' },
    });
    expect(edited.statusCode).toBe(200);
    expect(edited.json<{ comment: Comment }>().comment.body).toBe('Ship it on Monday');
    expect(edited.json<{ comment: Comment }>().comment.editedAt).not.toBe(null);

    // Empty or too long is refused, as on an issue.
    expect(
      (await request(thread, { method: 'POST', actor: member, payload: { body: '  ' } }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await request(thread, {
          method: 'POST',
          actor: member,
          payload: { body: 'x'.repeat(10_001) },
        })
      ).statusCode,
    ).toBe(400);

    const gone = await request(`${ws}/document-comments/${second.id}`, {
      method: 'DELETE',
      actor: member,
    });
    expect(gone.statusCode).toBe(204);
    expect((await listOf(member, thread)).map((c) => c.id)).toEqual([first.id]);

    const trail = await trailOf(workspace.id);
    const types = trail.map((row) => row.type);
    expect(types).toContain('document.commented');
    expect(types).toContain('document.comment_edited');
    for (const row of trail.filter((r) => r.type.startsWith('document.comment'))) {
      expect(row.payload).not.toContain('Ship it');
      expect(row.payload).not.toContain('Second thought');
    }
    expect(
      JSON.parse(trail.find((row) => row.type === 'document.comment_deleted')?.payload ?? 'null'),
    ).toEqual({
      documentId: document.id,
      projectId: null,
      authorId: member.id,
      moderated: false,
    });
  });

  test('a mention names the member it means', async () => {
    const { owner, guest, thread } = await team();
    const said = await comment(owner, thread, `Over to @${guest.username} and @nobody`);
    expect(said.mentions).toEqual([
      { handle: guest.username, userId: guest.id, username: guest.username },
    ]);
  });

  test("someone else's comment cannot be edited, by anyone, nor deleted but by an admin", async () => {
    const { owner, member, guest, workspace, ws, thread } = await team();
    const mine = await comment(member, thread, 'My words');
    const path = `${ws}/document-comments/${mine.id}`;

    for (const actor of [owner, guest]) {
      const edit = await request(path, { method: 'PATCH', actor, payload: { body: 'Theirs now' } });
      expect(edit.statusCode).toBe(403);
    }
    expect((await request(path, { method: 'DELETE', actor: guest })).statusCode).toBe(403);
    expect((await listOf(owner, thread))[0]?.body).toBe('My words');

    // The owner holds comment:delete_any: moderation, and the trail says so.
    expect((await request(path, { method: 'DELETE', actor: owner })).statusCode).toBe(204);
    expect(await listOf(owner, thread)).toEqual([]);
    const trail = await trailOf(workspace.id);
    expect(
      JSON.parse(trail.find((row) => row.type === 'document.comment_deleted')?.payload ?? 'null'),
    ).toMatchObject({ authorId: member.id, moderated: true });
  });

  test('a guest reads, comments, edits and deletes their own, and follows', async () => {
    const { guest, ws, thread, follow } = await team();
    const said = await comment(guest, thread, 'A question from outside');
    expect((await listOf(guest, thread)).map((c) => c.id)).toEqual([said.id]);
    const path = `${ws}/document-comments/${said.id}`;
    expect(
      (await request(path, { method: 'PATCH', actor: guest, payload: { body: 'Clearer' } }))
        .statusCode,
    ).toBe(200);
    // Commenting followed the document.
    expect((await request(follow, { actor: guest })).json() as unknown).toEqual({
      following: true,
    });
    expect((await request(path, { method: 'DELETE', actor: guest })).statusCode).toBe(204);
  });

  test('another workspace neither sees nor touches them', async () => {
    const { member, ws, thread, follow } = await team();
    const said = await comment(member, thread, 'Inside only');

    const stranger = await createActor('Stranger');
    const elsewhere = await createWorkspace(stranger, 'Elsewhere');
    const theirs = `/workspaces/${elsewhere.id}`;
    const documentPath = thread.replace(ws, theirs);
    expect((await request(documentPath, { actor: stranger })).statusCode).toBe(404);
    expect(
      (
        await request(documentPath, {
          method: 'POST',
          actor: stranger,
          payload: { body: 'Hello' },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (await request(follow.replace(ws, theirs), { method: 'PUT', actor: stranger })).statusCode,
    ).toBe(404);
    const commentPath = `${theirs}/document-comments/${said.id}`;
    expect(
      (await request(commentPath, { method: 'PATCH', actor: stranger, payload: { body: 'Mine' } }))
        .statusCode,
    ).toBe(404);
    expect((await request(commentPath, { method: 'DELETE', actor: stranger })).statusCode).toBe(
      404,
    );
    // Nor, not being a member, the workspace itself.
    expect((await request(thread, { actor: stranger })).statusCode).not.toBe(200);
    expect((await listOf(member, thread)).map((c) => c.body)).toEqual(['Inside only']);
  });
});

describe('following a document', () => {
  test('whoever started it follows; following can be read, set twice and undone', async () => {
    const { owner, member, follow } = await team();
    expect((await request(follow, { actor: owner })).json() as unknown).toEqual({
      following: true,
    });
    expect((await request(follow, { actor: member })).json() as unknown).toEqual({
      following: false,
    });
    expect((await request(follow, { method: 'PUT', actor: member })).json() as unknown).toEqual({
      following: true,
    });
    expect((await request(follow, { method: 'PUT', actor: member })).json() as unknown).toEqual({
      following: true,
    });
    expect((await request(follow, { method: 'DELETE', actor: member })).json() as unknown).toEqual({
      following: false,
    });
  });

  test('followers hear of a new comment, never the author; whoever it mentions hears once', async () => {
    const { owner, member, guest, document, thread, follow } = await team();
    await request(follow, { method: 'PUT', actor: member });

    const said = await comment(member, thread, 'Draft is ready');
    await runJobs();

    const ownerHeard = await told(owner, 'document_comment');
    expect(ownerHeard).toHaveLength(1);
    expect(ownerHeard[0]).toMatchObject({
      entityId: said.id,
      payload: {
        documentId: document.id,
        commentId: said.id,
        title: 'Launch plan',
        excerpt: 'Draft is ready',
      },
    });
    expect(await told(member, 'document_comment')).toEqual([]);
    // The guest neither follows nor was mentioned.
    expect(await told(guest, 'document_comment')).toEqual([]);

    // A mention reaches someone who does not follow, as a mention.
    const asked = await comment(owner, thread, `@${guest.username} can you check?`);
    await runJobs();
    const mentioned = await told(guest, 'mention');
    expect(mentioned).toHaveLength(1);
    expect(mentioned[0]?.payload).toMatchObject({ documentId: document.id, commentId: asked.id });
    // The member follows, so hears of the owner's comment; the owner, its author, does not.
    expect(await told(member, 'document_comment')).toHaveLength(1);
    expect(await told(owner, 'document_comment')).toHaveLength(1);

    // An edit tells nobody twice.
    await request(thread.replace(/documents\/[^/]+\/comments$/, `document-comments/${asked.id}`), {
      method: 'PATCH',
      actor: owner,
      payload: { body: `@${guest.username} could you check?` },
    });
    await runJobs();
    expect(await told(guest, 'mention')).toHaveLength(1);
    expect(await told(member, 'document_comment')).toHaveLength(1);

    // Deleted, its words leave every inbox with it.
    const gone = await request(
      thread.replace(/documents\/[^/]+\/comments$/, `document-comments/${said.id}`),
      { method: 'DELETE', actor: member },
    );
    expect(gone.statusCode).toBe(204);
    expect(await told(owner, 'document_comment')).toEqual([]);
  });

  test('unfollowing stops the notices, and a muted kind is respected', async () => {
    const { owner, member, guest, thread, follow } = await team();
    expect((await request(follow, { method: 'DELETE', actor: owner })).statusCode).toBe(200);
    await request(follow, { method: 'PUT', actor: guest });
    // The guest turns the kind off everywhere: nothing is made for them.
    for (const channel of ['in_app', 'email', 'push']) {
      const off = await request('/me/notification-settings', {
        method: 'PUT',
        actor: guest,
        payload: { kind: 'document_comment', channel, enabled: false },
      });
      expect(off.statusCode).toBe(200);
    }

    await comment(member, thread, 'Anyone there?');
    await runJobs();

    expect(await told(owner, 'document_comment')).toEqual([]);
    expect(await told(guest, 'document_comment')).toEqual([]);
  });
});

describe('leaving Robis', () => {
  test('a deleted account’s comments stay under Deleted user, as on an issue; its follows go', async () => {
    const { owner, member, thread } = await team();
    await comment(member, thread, 'Words that stay');
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: member,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);

    const [kept] = await listOf(owner, thread);
    expect(kept).toMatchObject({ body: 'Words that stay', authorName: 'Deleted user' });
    const { ownerDb } = await getHarness();
    const follows = await ownerDb
      .select()
      .from(documentWatchers)
      .where(eq(documentWatchers.userId, member.id));
    expect(follows).toEqual([]);
  });
});
