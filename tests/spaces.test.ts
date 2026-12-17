import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { placeReply } from '@robis/api/space-replies';
import { spaceReplies } from '@robis/database';
import { SPACE_REPLY_DEPTH_MAX } from '@robis/shared';
import { eq } from 'drizzle-orm';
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

/**
 * Spaces: topics within the workspace where a question gets a thread,
 * replies nest, the asker marks the answer, and reactions say what helped.
 * Done when a member can ask, a guest can answer, the asker (or an admin)
 * marks the answer, the most helpful lists count only marks from other
 * people, and nobody outside the workspace sees any of it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function team() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const guest = await createActor('Guest');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  return { owner, member, guest, ws: `/workspaces/${workspace.id}` };
}

async function made<T>(
  actor: Actor,
  url: string,
  payload: unknown,
  key: string,
): Promise<T & { id: string }> {
  const response = await request(url, { method: 'POST', actor, payload });
  if (response.statusCode !== 201)
    throw new Error(`${url}: ${response.statusCode} ${response.body}`);
  return response.json()[key];
}

const space = (actor: Actor, ws: string, name = 'Help desk') =>
  made<{ name: string }>(actor, `${ws}/spaces`, { name, description: 'Ask anything' }, 'space');
const thread = (actor: Actor, ws: string, spaceId: string, title = 'VPN drops at noon') =>
  made<{ kind: string }>(
    actor,
    `${ws}/spaces/${spaceId}/threads`,
    { kind: 'question', title, body: 'Every day, right at noon.' },
    'thread',
  );
const reply = (actor: Actor, ws: string, threadId: string, body: string, parentId?: string) =>
  made<{ depth: number; parentId: string | null }>(
    actor,
    `${ws}/space-threads/${threadId}/replies`,
    { body, ...(parentId ? { parentId } : {}) },
    'reply',
  );
const react = (actor: Actor, ws: string, targetId: string, reaction: string, on = true) =>
  request(`${ws}/space-reactions/${targetId}/${reaction}`, {
    method: on ? 'PUT' : 'DELETE',
    actor,
  });

describe('spaces and threads', () => {
  test('a member starts a space and asks; the space lists it with its count', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(member, ws);
    await thread(member, ws, desk.id);
    const { spaces } = (await request(`${ws}/spaces`, { actor: owner })).json();
    expect(spaces).toHaveLength(1);
    expect(spaces[0]).toMatchObject({ name: 'Help desk', threadCount: 1 });
    expect(spaces[0].lastActivityAt).not.toBeNull();
  });

  test('a name is used once per workspace, whatever its case', async () => {
    const { owner, ws } = await team();
    await space(owner, ws, 'Design');
    const again = await request(`${ws}/spaces`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'design' },
    });
    expect(again.statusCode).toBe(409);
  });

  test('a guest may reply but not start a space or a thread', async () => {
    const { owner, guest, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(owner, ws, desk.id);
    const startSpace = await request(`${ws}/spaces`, {
      method: 'POST',
      actor: guest,
      payload: { name: 'Mine' },
    });
    expect(startSpace.statusCode).toBe(403);
    const startThread = await request(`${ws}/spaces/${desk.id}/threads`, {
      method: 'POST',
      actor: guest,
      payload: { kind: 'idea', title: 'Mine' },
    });
    expect(startThread.statusCode).toBe(403);
    await reply(guest, ws, asked.id, 'Try the other gateway.');
  });

  test('nobody outside the workspace sees a space, a thread or a reply', async () => {
    const { owner, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(owner, ws, desk.id);
    const answer = await reply(owner, ws, asked.id, 'Restart it.');
    const stranger = await createActor('Stranger');
    for (const url of [
      `${ws}/spaces`,
      `${ws}/spaces/${desk.id}/threads`,
      `${ws}/space-threads/${asked.id}`,
    ]) {
      expect((await request(url, { actor: stranger })).statusCode).toBe(404);
    }
    expect((await react(stranger, ws, answer.id, 'helpful')).statusCode).toBe(404);
    // Another workspace's thread, asked for through your own, is not found either.
    const theirs = await createWorkspace(stranger, 'Elsewhere');
    expect(
      (await request(`/workspaces/${theirs.id}/space-threads/${asked.id}`, { actor: stranger }))
        .statusCode,
    ).toBe(404);
  });
});

describe('replies', () => {
  test('nest under the reply they answer, and the thread reads them with their parents', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(owner, ws, desk.id);
    const first = await reply(member, ws, asked.id, 'Is it the Wi-Fi?');
    const nested = await reply(owner, ws, asked.id, 'Wired too.', first.id);
    expect(nested).toMatchObject({ parentId: first.id, depth: 1 });
    const read = (await request(`${ws}/space-threads/${asked.id}`, { actor: member })).json();
    expect(read.replies.map((r: { id: string }) => r.id)).toEqual([first.id, nested.id]);
    expect(read.thread.replyCount).toBe(2);
    expect(read.truncated).toBe(false);
  });

  test('a reply to a reply in another thread is refused', async () => {
    const { owner, ws } = await team();
    const desk = await space(owner, ws);
    const one = await thread(owner, ws, desk.id, 'One');
    const two = await thread(owner, ws, desk.id, 'Two');
    const there = await reply(owner, ws, one.id, 'Over here.');
    const crossed = await request(`${ws}/space-threads/${two.id}/replies`, {
      method: 'POST',
      actor: owner,
      payload: { body: 'Mixed up', parentId: there.id },
    });
    expect(crossed.statusCode).toBe(400);
  });

  test('past the deepest level, a reply sits beside its parent', () => {
    const deepest = { id: 'deep', parentId: 'above', depth: SPACE_REPLY_DEPTH_MAX };
    expect(placeReply(deepest)).toEqual({ parentId: 'above', depth: SPACE_REPLY_DEPTH_MAX });
    expect(placeReply({ id: 'top', parentId: null, depth: 0 })).toEqual({
      parentId: 'top',
      depth: 1,
    });
    expect(placeReply(null)).toEqual({ parentId: null, depth: 0 });
  });

  test('taken down, a reply keeps its place without its words; only its writer or an admin may', async () => {
    const { owner, member, guest, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(owner, ws, desk.id);
    const first = await reply(guest, ws, asked.id, 'Something to regret.');
    await reply(member, ws, asked.id, 'Under it.', first.id);
    expect(
      (await request(`${ws}/space-replies/${first.id}`, { method: 'DELETE', actor: member }))
        .statusCode,
    ).toBe(403);
    expect(
      (await request(`${ws}/space-replies/${first.id}`, { method: 'DELETE', actor: guest }))
        .statusCode,
    ).toBe(204);
    const read = (await request(`${ws}/space-threads/${asked.id}`, { actor: owner })).json();
    expect(read.replies[0]).toMatchObject({ id: first.id, deleted: true, body: '' });
    expect(read.replies[1].parentId).toBe(first.id);
    expect(read.thread.replyCount).toBe(1);
  });
});

describe('the answer', () => {
  test('whoever asked marks it; another member may not; a non-question has none', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(member, ws, desk.id);
    const answer = await reply(owner, ws, asked.id, 'Turn off the noon backup.');
    const path = `${ws}/space-threads/${asked.id}/answer`;

    const someoneElse = await createActor('Other');
    await addMember(owner, ws.split('/')[2]!, someoneElse, 'MEMBER');
    expect(
      (await request(path, { method: 'PUT', actor: someoneElse, payload: { replyId: answer.id } }))
        .statusCode,
    ).toBe(403);
    const marked = await request(path, {
      method: 'PUT',
      actor: member,
      payload: { replyId: answer.id },
    });
    expect(marked.json<{ solvedReplyId: string }>()).toEqual({ solvedReplyId: answer.id });
    const unanswered = (
      await request(`${ws}/spaces/${desk.id}/threads?sort=unanswered`, { actor: owner })
    ).json();
    expect(unanswered.threads).toHaveLength(0);

    const idea = await made<{ id: string }>(
      owner,
      `${ws}/spaces/${desk.id}/threads`,
      { kind: 'idea', title: 'Snacks on Friday' },
      'thread',
    );
    const wrong = await request(`${ws}/space-threads/${idea.id}/answer`, {
      method: 'PUT',
      actor: owner,
      payload: { replyId: null },
    });
    expect(wrong.statusCode).toBe(400);
  });

  test('taking down the answer clears it', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(member, ws, desk.id);
    const answer = await reply(owner, ws, asked.id, 'This.');
    await request(`${ws}/space-threads/${asked.id}/answer`, {
      method: 'PUT',
      actor: member,
      payload: { replyId: answer.id },
    });
    await request(`${ws}/space-replies/${answer.id}`, { method: 'DELETE', actor: owner });
    const read = (await request(`${ws}/space-threads/${asked.id}`, { actor: member })).json();
    expect(read.thread).toMatchObject({ solvedReplyId: null, solved: false });
  });
});

describe('reactions and the most helpful', () => {
  test('reactions on threads and replies show who; a thread with more sorts first under top', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    const quiet = await thread(owner, ws, desk.id, 'Quiet');
    const loved = await thread(owner, ws, desk.id, 'Loved');
    await thread(owner, ws, desk.id, 'Newest');
    expect((await react(member, ws, loved.id, 'insightful')).statusCode).toBe(204);
    expect((await react(owner, ws, loved.id, 'celebrate')).statusCode).toBe(204);
    expect((await react(owner, ws, quiet.id, 'thanks')).statusCode).toBe(204);
    const top = (
      await request(`${ws}/spaces/${desk.id}/threads?sort=top`, { actor: owner })
    ).json();
    expect(top.threads[0]).toMatchObject({ id: loved.id });
    expect(top.threads[0].reactions.insightful).toEqual([member.id]);
  });

  test('count Helpful marks from other people, and answers to other people’s questions', async () => {
    const { owner, member, guest, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(owner, ws, desk.id);
    const good = await reply(member, ws, asked.id, 'Move the backup to midnight.');
    const own = await reply(guest, ws, asked.id, 'Me too.');
    await react(owner, ws, good.id, 'helpful');
    await react(guest, ws, good.id, 'helpful');
    // Marking your own reply helpful counts for nothing.
    await react(guest, ws, own.id, 'helpful');
    await request(`${ws}/space-threads/${asked.id}/answer`, {
      method: 'PUT',
      actor: owner,
      payload: { replyId: good.id },
    });

    for (const period of ['week', 'month', 'all']) {
      const leaders = (
        await request(`${ws}/spaces-leaders?period=${period}`, { actor: guest })
      ).json();
      expect(leaders.people).toEqual([{ userId: member.id, helpful: 2, answers: 1 }]);
      expect(leaders.replies).toHaveLength(1);
      expect(leaders.replies[0]).toMatchObject({
        replyId: good.id,
        helpful: 2,
        answer: true,
        spaceName: 'Help desk',
      });
    }
  });

  test('a reply taken down takes its reactions with it', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(owner, ws, desk.id);
    const gone = await reply(member, ws, asked.id, 'Oops.');
    await react(owner, ws, gone.id, 'helpful');
    await request(`${ws}/space-replies/${gone.id}`, { method: 'DELETE', actor: member });
    expect((await react(owner, ws, gone.id, 'helpful')).statusCode).toBe(404);
    const leaders = (await request(`${ws}/spaces-leaders?period=all`, { actor: owner })).json();
    expect(leaders.people).toEqual([]);
  });

  test('a thread taken down by an admin goes with its replies', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(member, ws, desk.id);
    const answer = await reply(owner, ws, asked.id, 'Done.');
    await request(`${ws}/space-threads/${asked.id}/answer`, {
      method: 'PUT',
      actor: member,
      payload: { replyId: answer.id },
    });
    expect(
      (await request(`${ws}/space-threads/${asked.id}`, { method: 'DELETE', actor: owner }))
        .statusCode,
    ).toBe(204);
    expect((await request(`${ws}/space-threads/${asked.id}`, { actor: owner })).statusCode).toBe(
      404,
    );
  });
});

describe('what the review asked for', () => {
  test('Helpful marks from someone who has left stop counting', async () => {
    const { owner, member, guest, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(owner, ws, desk.id);
    const good = await reply(member, ws, asked.id, 'Try this.');
    await react(guest, ws, good.id, 'helpful');
    await react(owner, ws, good.id, 'helpful');
    const removed = await request(`${ws}/members/${guest.id}`, { method: 'DELETE', actor: owner });
    expect(removed.statusCode).toBe(204);
    const leaders = (await request(`${ws}/spaces-leaders?period=all`, { actor: owner })).json();
    expect(leaders.people).toEqual([{ userId: member.id, helpful: 1, answers: 0 }]);
    expect(leaders.replies[0].helpful).toBe(1);
  });

  test('an answer counts in the week it was marked, not when the reply was written', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(owner, ws, desk.id);
    const old = await reply(member, ws, asked.id, 'Written long ago.');
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(spaceReplies)
      .set({ createdAt: new Date(Date.now() - 90 * 86_400_000) })
      .where(eq(spaceReplies.id, old.id));
    await request(`${ws}/space-threads/${asked.id}/answer`, {
      method: 'PUT',
      actor: owner,
      payload: { replyId: old.id },
    });
    const week = (await request(`${ws}/spaces-leaders?period=week`, { actor: owner })).json();
    expect(week.people).toEqual([{ userId: member.id, helpful: 0, answers: 1 }]);
  });

  test('a reply taken down cannot be marked the answer', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(owner, ws, desk.id);
    const gone = await reply(member, ws, asked.id, 'Never mind.');
    await request(`${ws}/space-replies/${gone.id}`, { method: 'DELETE', actor: member });
    const marked = await request(`${ws}/space-threads/${asked.id}/answer`, {
      method: 'PUT',
      actor: owner,
      payload: { replyId: gone.id },
    });
    expect(marked.statusCode).toBe(400);
    const read = (await request(`${ws}/space-threads/${asked.id}`, { actor: owner })).json();
    expect(read.thread.solved).toBe(false);
  });
});

describe('pinned threads', () => {
  const pin = (actor: Actor, ws: string, threadId: string, on = true) =>
    request(`${ws}/space-threads/${threadId}/pin`, { method: on ? 'PUT' : 'DELETE', actor });
  const listed = async (actor: Actor, ws: string, spaceId: string, sort = 'active') =>
    (await request(`${ws}/spaces/${spaceId}/threads?sort=${sort}`, { actor })).json<{
      threads: { id: string; pinnedAt: string | null }[];
    }>().threads;

  test('an admin pins a thread to the top of its space; a member may not', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    const older = await thread(member, ws, desk.id, 'Older question');
    const newer = await thread(member, ws, desk.id, 'Newer question');

    expect((await pin(member, ws, older.id)).statusCode).toBe(403);
    const pinned = await pin(owner, ws, older.id);
    expect(pinned.statusCode).toBe(200);
    expect(pinned.json<{ pinnedAt: string }>().pinnedAt).toBeString();

    for (const sort of ['active', 'new', 'top']) {
      const threads = await listed(member, ws, desk.id, sort);
      expect(threads.map((t) => t.id)).toEqual([older.id, newer.id]);
    }
    expect((await listed(member, ws, desk.id))[0]?.pinnedAt).toBeString();
  });

  test('pinning twice is once, and unpinning puts it back in its place', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    const older = await thread(member, ws, desk.id, 'Older question');
    const newer = await thread(member, ws, desk.id, 'Newer question');
    const first = (await pin(owner, ws, older.id)).json<{ pinnedAt: string }>().pinnedAt;
    expect((await pin(owner, ws, older.id)).json<{ pinnedAt: string }>().pinnedAt).toBe(first);

    expect((await pin(owner, ws, older.id, false)).statusCode).toBe(204);
    expect((await pin(owner, ws, older.id, false)).statusCode).toBe(204);
    expect((await listed(member, ws, desk.id)).map((t) => t.id)).toEqual([newer.id, older.id]);
  });

  test('a space holds three pinned threads at most', async () => {
    const { owner, ws } = await team();
    const desk = await space(owner, ws);
    const threads = [];
    for (const title of ['One', 'Two', 'Three', 'Four']) {
      threads.push(await thread(owner, ws, desk.id, title));
    }
    for (const one of threads.slice(0, 3)) {
      expect((await pin(owner, ws, one.id)).statusCode).toBe(200);
    }
    const fourth = await pin(owner, ws, threads[3]!.id);
    expect(fourth.statusCode).toBe(409);
    expect(fourth.json<{ error: string }>().error).toBe('too_many_pins');
  });

  test('nobody outside the workspace can pin', async () => {
    const { owner, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(owner, ws, desk.id);
    const stranger = await createActor('Stranger');
    // Not told the workspace or the thread is there at all.
    expect((await pin(stranger, ws, asked.id)).statusCode).toBe(404);
  });

  test('an admin cannot pin a thread from another workspace, or one that is no thread', async () => {
    const theirs = await team();
    const elsewhere = await thread(
      theirs.owner,
      theirs.ws,
      (await space(theirs.owner, theirs.ws)).id,
    );
    const { owner, ws } = await team();
    expect((await pin(owner, ws, elsewhere.id)).statusCode).toBe(404);
    expect((await pin(owner, ws, elsewhere.id, false)).statusCode).toBe(404);
    expect((await pin(owner, ws, 'not-a-thread')).statusCode).toBe(404);
  });

  test('pins made at once still stop at three', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    const threads = [];
    for (const title of ['One', 'Two', 'Three', 'Four', 'Five']) {
      threads.push(await thread(owner, ws, desk.id, title));
    }
    for (const one of threads.slice(0, 2)) await pin(owner, ws, one.id);
    const codes = (await Promise.all(threads.slice(2).map((one) => pin(owner, ws, one.id)))).map(
      (reply) => reply.statusCode,
    );
    expect([...codes].sort()).toEqual([200, 409, 409]);
    const pinned = (await listed(member, ws, desk.id)).filter((t) => t.pinnedAt);
    expect(pinned).toHaveLength(3);
  });
});

describe('editing a space', () => {
  const edit = (actor: Actor, ws: string, spaceId: string, payload: Record<string, string>) =>
    request(`${ws}/spaces/${spaceId}`, { method: 'PATCH', actor, payload });

  test('an admin renames a space and changes its description; a member may not', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(member, ws);

    expect((await edit(member, ws, desk.id, { name: 'Mine now' })).statusCode).toBe(403);
    const renamed = await edit(owner, ws, desk.id, { name: '  IT help  ' });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json<{ space: { name: string } }>().space.name).toBe('IT help');
    await edit(owner, ws, desk.id, { description: 'Laptops, VPN and passwords' });

    const { spaces } = (await request(`${ws}/spaces`, { actor: member })).json<{
      spaces: { id: string; name: string; description: string }[];
    }>();
    expect(spaces.find((one) => one.id === desk.id)).toMatchObject({
      name: 'IT help',
      description: 'Laptops, VPN and passwords',
    });
  });

  test('a name taken by another space, whatever the case, is refused', async () => {
    const { owner, ws } = await team();
    await space(owner, ws, 'Design');
    const desk = await space(owner, ws);
    const clash = await edit(owner, ws, desk.id, { name: 'design' });
    expect(clash.statusCode).toBe(409);
    expect(clash.json<{ error: string }>().error).toBe('space_exists');
    // Changing only the case of its own name is fine.
    expect((await edit(owner, ws, desk.id, { name: 'HELP DESK' })).statusCode).toBe(200);
  });

  test('a description can be cleared, and saving nothing new changes nothing', async () => {
    const { owner, ws } = await team();
    const desk = await space(owner, ws);
    await edit(owner, ws, desk.id, { description: 'Laptops and VPN' });
    const cleared = await edit(owner, ws, desk.id, { description: '' });
    expect(cleared.json<{ space: { description: string } }>().space.description).toBe('');
    const same = await edit(owner, ws, desk.id, { name: 'Help desk' });
    expect(same.statusCode).toBe(200);
    expect(same.json<{ space: { name: string } }>().space.name).toBe('Help desk');
  });

  test('an empty change or an empty name is refused', async () => {
    const { owner, ws } = await team();
    const desk = await space(owner, ws);
    expect((await edit(owner, ws, desk.id, {})).statusCode).toBe(400);
    expect((await edit(owner, ws, desk.id, { name: '   ' })).statusCode).toBe(400);
  });

  test('nobody outside the workspace, or naming another workspace’s space, can edit', async () => {
    const theirs = await team();
    const elsewhere = await space(theirs.owner, theirs.ws);
    const { owner, ws } = await team();
    const stranger = await createActor('Stranger');
    expect((await edit(stranger, theirs.ws, elsewhere.id, { name: 'Taken' })).statusCode).toBe(404);
    expect((await edit(owner, ws, elsewhere.id, { name: 'Taken' })).statusCode).toBe(404);
    expect((await edit(owner, ws, 'not-a-space', { name: 'Taken' })).statusCode).toBe(404);
  });
});

describe('archiving a space', () => {
  const archive = (actor: Actor, ws: string, spaceId: string, on = true) =>
    request(`${ws}/spaces/${spaceId}/archive`, { method: on ? 'PUT' : 'DELETE', actor });

  test('an admin archives a space; a member may not', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    expect((await archive(member, ws, desk.id)).statusCode).toBe(403);
    const done = await archive(owner, ws, desk.id);
    expect(done.statusCode).toBe(200);
    expect(done.json<{ archivedAt: string }>().archivedAt).toBeString();
    const { spaces } = (await request(`${ws}/spaces`, { actor: member })).json<{
      spaces: { id: string; archivedAt: string | null }[];
    }>();
    expect(spaces.find((one) => one.id === desk.id)?.archivedAt).toBeString();
  });

  test('an archived space takes no threads or replies, but still reads', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(member, ws, desk.id);
    await archive(owner, ws, desk.id);

    const started = await request(`${ws}/spaces/${desk.id}/threads`, {
      method: 'POST',
      actor: member,
      payload: { kind: 'question', title: 'Too late?', body: '' },
    });
    expect(started.statusCode).toBe(409);
    expect(started.json<{ error: string }>().error).toBe('space_archived');
    const replied = await request(`${ws}/space-threads/${asked.id}/replies`, {
      method: 'POST',
      actor: member,
      payload: { body: 'Still here?' },
    });
    expect(replied.statusCode).toBe(409);

    const page = await request(`${ws}/space-threads/${asked.id}`, { actor: member });
    expect(page.statusCode).toBe(200);
    expect(page.json<{ thread: { spaceArchived: boolean } }>().thread.spaceArchived).toBe(true);
  });

  test('archiving twice is once, and opening it again lets people reply', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(member, ws, desk.id);
    const first = (await archive(owner, ws, desk.id)).json<{ archivedAt: string }>().archivedAt;
    expect((await archive(owner, ws, desk.id)).json<{ archivedAt: string }>().archivedAt).toBe(
      first,
    );
    expect((await archive(owner, ws, desk.id, false)).statusCode).toBe(204);
    expect((await archive(owner, ws, desk.id, false)).statusCode).toBe(204);
    const replied = await request(`${ws}/space-threads/${asked.id}/replies`, {
      method: 'POST',
      actor: member,
      payload: { body: 'Back again' },
    });
    expect(replied.statusCode).toBe(201);
    const page = await request(`${ws}/space-threads/${asked.id}`, { actor: member });
    expect(page.json<{ thread: { spaceArchived: boolean } }>().thread.spaceArchived).toBe(false);
  });

  test('nobody outside the workspace, or naming another workspace’s space, can archive', async () => {
    const theirs = await team();
    const elsewhere = await space(theirs.owner, theirs.ws);
    const { owner, ws } = await team();
    const stranger = await createActor('Stranger');
    expect((await archive(stranger, theirs.ws, elsewhere.id)).statusCode).toBe(404);
    expect((await archive(owner, ws, elsewhere.id)).statusCode).toBe(404);
    expect((await archive(owner, ws, 'not-a-space')).statusCode).toBe(404);
  });
});

describe('questions waiting in a space', () => {
  test('the list counts questions with no answer marked, as Unanswered does', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    const first = await thread(member, ws, desk.id, 'First question');
    await thread(member, ws, desk.id, 'Second question');
    await made(
      member,
      `${ws}/spaces/${desk.id}/threads`,
      { kind: 'idea', title: 'Not a question', body: '' },
      'thread',
    );
    const waiting = async () =>
      (await request(`${ws}/spaces`, { actor: owner }))
        .json<{ spaces: { id: string; unansweredCount: number }[] }>()
        .spaces.find((one) => one.id === desk.id)?.unansweredCount;
    expect(await waiting()).toBe(2);

    const answer = await made<{ body: string }>(
      owner,
      `${ws}/space-threads/${first.id}/replies`,
      { body: 'Turn off the noon backup.' },
      'reply',
    );
    const marked = await request(`${ws}/space-threads/${first.id}/answer`, {
      method: 'PUT',
      actor: member,
      payload: { replyId: answer.id },
    });
    expect(marked.statusCode).toBe(200);
    expect(await waiting()).toBe(1);
  });
});

describe('editing your own words', () => {
  const editThread = (actor: Actor, ws: string, threadId: string, payload: unknown) =>
    request(`${ws}/space-threads/${threadId}`, { method: 'PATCH', actor, payload });
  const editReply = (actor: Actor, ws: string, replyId: string, payload: unknown) =>
    request(`${ws}/space-replies/${replyId}`, { method: 'PATCH', actor, payload });
  const read = async (actor: Actor, ws: string, threadId: string) =>
    (await request(`${ws}/space-threads/${threadId}`, { actor })).json<{
      thread: { title: string; body: string; editedAt: string | null };
      replies: { id: string; body: string; editedAt: string | null }[];
    }>();

  test('the writer changes a thread’s title and words, and it reads as edited', async () => {
    const { member, ws } = await team();
    const desk = await space(member, ws);
    const asked = await thread(member, ws, desk.id);
    expect((await read(member, ws, asked.id)).thread.editedAt).toBeNull();

    const done = await editThread(member, ws, asked.id, {
      title: '  VPN drops at noon and one  ',
      body: 'Only on Wi-Fi.',
    });
    expect(done.statusCode).toBe(200);
    expect(done.json<{ thread: { title: string } }>().thread.title).toBe(
      'VPN drops at noon and one',
    );
    const after = await read(member, ws, asked.id);
    expect(after.thread).toMatchObject({
      title: 'VPN drops at noon and one',
      body: 'Only on Wi-Fi.',
    });
    expect(after.thread.editedAt).toBeString();
  });

  test('the writer changes a reply’s words; nobody else may, admins included', async () => {
    const { owner, member, guest, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(owner, ws, desk.id);
    const answer = await reply(guest, ws, asked.id, 'Turn off the backup.');

    expect((await editReply(owner, ws, answer.id, { body: 'Rewritten' })).statusCode).toBe(403);
    expect((await editReply(member, ws, answer.id, { body: 'Rewritten' })).statusCode).toBe(403);
    expect((await editThread(member, ws, asked.id, { title: 'Mine' })).statusCode).toBe(403);
    const done = await editReply(guest, ws, answer.id, { body: 'Turn off the noon backup.' });
    expect(done.statusCode).toBe(200);
    const [shown] = (await read(owner, ws, asked.id)).replies;
    expect(shown).toMatchObject({ body: 'Turn off the noon backup.' });
    expect(shown?.editedAt).toBeString();
  });

  test('the same words again change nothing and are not marked as edited', async () => {
    const { member, ws } = await team();
    const desk = await space(member, ws);
    const asked = await thread(member, ws, desk.id);
    const mine = await reply(member, ws, asked.id, 'Same words');
    expect((await editReply(member, ws, mine.id, { body: '  Same words ' })).statusCode).toBe(200);
    expect(
      (await editThread(member, ws, asked.id, { title: 'VPN drops at noon' })).statusCode,
    ).toBe(200);
    const after = await read(member, ws, asked.id);
    expect(after.thread.editedAt).toBeNull();
    expect(after.replies[0]?.editedAt).toBeNull();
  });

  test('empty words, no change at all, or a reply taken down are refused', async () => {
    const { member, ws } = await team();
    const desk = await space(member, ws);
    const asked = await thread(member, ws, desk.id);
    const mine = await reply(member, ws, asked.id, 'Soon gone');
    expect((await editReply(member, ws, mine.id, { body: '   ' })).statusCode).toBe(400);
    expect((await editThread(member, ws, asked.id, { title: ' ' })).statusCode).toBe(400);
    expect((await editThread(member, ws, asked.id, {})).statusCode).toBe(400);
    await request(`${ws}/space-replies/${mine.id}`, { method: 'DELETE', actor: member });
    expect((await editReply(member, ws, mine.id, { body: 'Back again' })).statusCode).toBe(404);
  });

  test('an archived space takes no edits', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(member, ws, desk.id);
    const mine = await reply(member, ws, asked.id, 'Before the archive');
    await request(`${ws}/spaces/${desk.id}/archive`, { method: 'PUT', actor: owner });
    const thrown = await editThread(member, ws, asked.id, { title: 'After' });
    expect(thrown.statusCode).toBe(409);
    expect(thrown.json<{ error: string }>().error).toBe('space_archived');
    expect((await editReply(member, ws, mine.id, { body: 'After' })).statusCode).toBe(409);
  });

  test('nobody outside the workspace, or naming another workspace’s thread, can edit', async () => {
    const { member, ws } = await team();
    const desk = await space(member, ws);
    const asked = await thread(member, ws, desk.id);
    const mine = await reply(member, ws, asked.id, 'Mine');
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger);
    const elsewhere = `/workspaces/${theirs.id}`;
    expect((await editThread(stranger, ws, asked.id, { title: 'x' })).statusCode).toBe(404);
    expect((await editReply(stranger, ws, mine.id, { body: 'x' })).statusCode).toBe(404);
    expect((await editThread(stranger, elsewhere, asked.id, { title: 'x' })).statusCode).toBe(404);
    expect((await editReply(stranger, elsewhere, mine.id, { body: 'x' })).statusCode).toBe(404);
    expect((await editReply(member, ws, 'not-a-reply', { body: 'x' })).statusCode).toBe(404);
    expect((await editThread(member, ws, 'not-a-thread', { title: 'x' })).statusCode).toBe(404);
  });
});

describe('issues linked to a thread', () => {
  const link = (actor: Actor, ws: string, threadId: string, issueId: string, on = true) =>
    request(`${ws}/space-threads/${threadId}/issues/${issueId}`, {
      method: on ? 'PUT' : 'DELETE',
      actor,
    });
  async function anIssue(actor: Actor, ws: string, title = 'Fix the noon VPN drop') {
    // A project of its own, named for the issue, so each name is new.
    const project = await createProject(actor, ws.split('/')[2]!, title);
    const made = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      actor,
      payload: { title },
    });
    return { ...(made.json().issue as { id: string; key: string }), projectId: project.id };
  }
  const linked = async (actor: Actor, ws: string, threadId: string) =>
    (await request(`${ws}/space-threads/${threadId}`, { actor })).json<{
      thread: { linkedIssues: { id: string; key: string; title: string; status: string }[] };
    }>().thread.linkedIssues;

  test('anyone who may reply links an issue, once, and the thread shows its key and status', async () => {
    const { owner, guest, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(owner, ws, desk.id);
    const issue = await anIssue(owner, ws);

    expect((await link(guest, ws, asked.id, issue.id)).statusCode).toBe(204);
    expect((await link(guest, ws, asked.id, issue.id)).statusCode).toBe(204);
    const shown = await linked(owner, ws, asked.id);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({
      id: issue.id,
      key: issue.key,
      title: 'Fix the noon VPN drop',
      status: 'TODO',
    });
  });

  test('whoever linked it, the thread’s writer or an admin takes it off; others may not', async () => {
    const { owner, member, guest, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(member, ws, desk.id);
    const issue = await anIssue(owner, ws);
    const other = await anIssue(owner, ws, 'Another');
    await link(guest, ws, asked.id, issue.id);
    await link(member, ws, asked.id, other.id);

    expect((await link(guest, ws, asked.id, other.id, false)).statusCode).toBe(403);
    expect((await link(member, ws, asked.id, issue.id, false)).statusCode).toBe(204);
    expect((await link(owner, ws, asked.id, other.id, false)).statusCode).toBe(204);
    expect(await linked(owner, ws, asked.id)).toEqual([]);
    // Taking off what is not there is done already.
    expect((await link(guest, ws, asked.id, issue.id, false)).statusCode).toBe(204);
    const kept = await request(`${ws}/issues/${issue.id}`, { actor: owner });
    expect(kept.statusCode).toBe(200);
  });

  test('a thread links ten issues at most, and links at once never pass that', async () => {
    const { owner, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(owner, ws, desk.id);
    const project = await createProject(owner, ws.split('/')[2]!);
    const made: string[] = [];
    for (let i = 0; i < 13; i += 1) {
      const response = await request(`${ws}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title: `Issue ${i}` },
      });
      made.push(response.json().issue.id);
    }
    for (const id of made.slice(0, 8)) await link(owner, ws, asked.id, id);
    const codes = await Promise.all(made.slice(8).map((id) => link(owner, ws, asked.id, id)));
    expect(codes.map((r) => r.statusCode).sort()).toEqual([204, 204, 409, 409, 409]);
    const refused = codes.find((r) => r.statusCode === 409);
    expect(refused?.json<{ error: string }>().error).toBe('too_many_issues');
    expect(await linked(owner, ws, asked.id)).toHaveLength(10);
  });

  test('an issue deleted goes from the thread; an archived space takes no new links', async () => {
    const { owner, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(owner, ws, desk.id);
    const issue = await anIssue(owner, ws);
    const later = await anIssue(owner, ws, 'Later');
    await link(owner, ws, asked.id, issue.id);
    await request(`${ws}/issues/${issue.id}`, { method: 'DELETE', actor: owner });
    expect(await linked(owner, ws, asked.id)).toEqual([]);

    await request(`${ws}/spaces/${desk.id}/archive`, { method: 'PUT', actor: owner });
    const refused = await link(owner, ws, asked.id, later.id);
    expect(refused.statusCode).toBe(409);
    expect(refused.json<{ error: string }>().error).toBe('space_archived');
  });

  test('nobody outside the workspace links, and another workspace’s issue cannot be linked', async () => {
    const { owner, ws } = await team();
    const desk = await space(owner, ws);
    const asked = await thread(owner, ws, desk.id);
    const mine = await anIssue(owner, ws);
    const stranger = await createActor('Stranger');
    const theirs = `/workspaces/${(await createWorkspace(stranger)).id}`;
    const foreign = await anIssue(stranger, theirs, 'Their issue');

    expect((await link(stranger, ws, asked.id, mine.id)).statusCode).toBe(404);
    expect((await link(stranger, theirs, asked.id, foreign.id)).statusCode).toBe(404);
    expect((await link(owner, ws, asked.id, foreign.id)).statusCode).toBe(404);
    expect((await link(owner, ws, asked.id, 'not-an-issue')).statusCode).toBe(404);
    expect((await link(owner, ws, 'not-a-thread', mine.id)).statusCode).toBe(404);
    expect(await linked(owner, ws, asked.id)).toEqual([]);
  });
});

describe('threads asked before', () => {
  const mark = (actor: Actor, ws: string, threadId: string, of: string | null) =>
    of
      ? request(`${ws}/space-threads/${threadId}/duplicate`, {
          method: 'PUT',
          actor,
          payload: { of },
        })
      : request(`${ws}/space-threads/${threadId}/duplicate`, { method: 'DELETE', actor });
  const page = async (actor: Actor, ws: string, threadId: string) =>
    (await request(`${ws}/space-threads/${threadId}`, { actor })).json<{
      thread: {
        duplicateOfId: string | null;
        duplicateOf: { id: string; title: string; solved: boolean } | null;
      };
    }>().thread;

  test('whoever asked marks it; it points to the first and takes no new replies', async () => {
    const { owner, member, guest, ws } = await team();
    const desk = await space(owner, ws);
    const first = await thread(owner, ws, desk.id, 'VPN drops at noon');
    const again = await thread(member, ws, desk.id, 'The VPN keeps dropping');

    expect((await mark(guest, ws, again.id, first.id)).statusCode).toBe(403);
    const done = await mark(member, ws, again.id, first.id);
    expect(done.statusCode).toBe(200);
    expect(done.json<{ duplicateOf: { title: string } }>().duplicateOf.title).toBe(
      'VPN drops at noon',
    );
    const shown = await page(guest, ws, again.id);
    expect(shown.duplicateOfId).toBe(first.id);
    expect(shown.duplicateOf).toMatchObject({
      id: first.id,
      title: 'VPN drops at noon',
      solved: false,
    });

    const refused = await request(`${ws}/space-threads/${again.id}/replies`, {
      method: 'POST',
      actor: guest,
      payload: { body: 'Same here' },
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json<{ error: string }>().error).toBe('thread_duplicate');
  });

  test('a duplicate no longer waits as unanswered; unmarked, it waits and takes replies again', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    const first = await thread(owner, ws, desk.id, 'VPN drops at noon');
    const again = await thread(member, ws, desk.id, 'The VPN keeps dropping');
    const waiting = async () => {
      const { spaces } = (await request(`${ws}/spaces`, { actor: owner })).json<{
        spaces: { id: string; unansweredCount: number }[];
      }>();
      const list = (
        await request(`${ws}/spaces/${desk.id}/threads?sort=unanswered`, { actor: owner })
      ).json<{ threads: { id: string }[] }>().threads;
      return {
        count: spaces.find((one) => one.id === desk.id)?.unansweredCount,
        ids: list.map((one) => one.id),
      };
    };
    expect((await waiting()).count).toBe(2);

    await mark(owner, ws, again.id, first.id);
    expect(await waiting()).toEqual({ count: 1, ids: [first.id] });

    expect((await mark(member, ws, again.id, null)).statusCode).toBe(204);
    expect((await mark(member, ws, again.id, null)).statusCode).toBe(204);
    expect((await waiting()).count).toBe(2);
    expect((await page(owner, ws, again.id)).duplicateOf).toBeNull();
    expect((await reply(owner, ws, again.id, 'Try the wired network')).depth).toBe(0);
  });

  test('marks stay one step deep, and no two threads point at each other', async () => {
    const { owner, ws } = await team();
    const desk = await space(owner, ws);
    const a = await thread(owner, ws, desk.id, 'First');
    const b = await thread(owner, ws, desk.id, 'Second');
    const c = await thread(owner, ws, desk.id, 'Third');

    await mark(owner, ws, b.id, a.id);
    const chained = await mark(owner, ws, c.id, b.id);
    expect(chained.statusCode).toBe(409);
    expect(chained.json<{ error: string }>().error).toBe('duplicate_chain');
    expect((await mark(owner, ws, a.id, b.id)).statusCode).toBe(409);
    const self = await mark(owner, ws, a.id, a.id);
    expect(self.statusCode).toBe(400);

    // The first turns out to be a duplicate of a third: what pointed at it moves on.
    expect((await mark(owner, ws, a.id, c.id)).statusCode).toBe(200);
    expect((await page(owner, ws, b.id)).duplicateOfId).toBe(c.id);
    expect((await page(owner, ws, a.id)).duplicateOfId).toBe(c.id);

    const d = await thread(owner, ws, desk.id, 'Fourth');
    const e = await thread(owner, ws, desk.id, 'Fifth');
    const both = await Promise.all([mark(owner, ws, d.id, e.id), mark(owner, ws, e.id, d.id)]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
  });

  test('a first thread taken down frees its duplicates', async () => {
    const { owner, member, ws } = await team();
    const desk = await space(owner, ws);
    const first = await thread(owner, ws, desk.id, 'VPN drops at noon');
    const again = await thread(member, ws, desk.id, 'The VPN keeps dropping');
    await mark(member, ws, again.id, first.id);
    await request(`${ws}/space-threads/${first.id}`, { method: 'DELETE', actor: owner });
    expect((await page(member, ws, again.id)).duplicateOf).toBeNull();
    expect((await reply(owner, ws, again.id, 'Back open')).depth).toBe(0);
  });

  test('nobody outside the workspace marks, nor points at another workspace’s thread', async () => {
    const { owner, ws } = await team();
    const desk = await space(owner, ws);
    const mine = await thread(owner, ws, desk.id, 'Mine');
    const stranger = await createActor('Stranger');
    const theirsWs = `/workspaces/${(await createWorkspace(stranger)).id}`;
    const theirDesk = await space(stranger, theirsWs);
    const theirs = await thread(stranger, theirsWs, theirDesk.id, 'Theirs');

    expect((await mark(stranger, ws, mine.id, theirs.id)).statusCode).toBe(404);
    expect((await mark(owner, ws, mine.id, theirs.id)).statusCode).toBe(404);
    expect((await mark(stranger, theirsWs, mine.id, theirs.id)).statusCode).toBe(404);
    expect((await mark(owner, ws, 'not-a-thread', mine.id)).statusCode).toBe(404);
    expect((await mark(owner, ws, mine.id, 'not-a-uuid')).statusCode).toBe(400);
  });
});
