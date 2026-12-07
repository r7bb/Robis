import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { savedReplies } from '@robis/database';
import { SAVED_REPLIES_MAX } from '@robis/shared';
import { closeHarness, createActor, getHarness, request, resetDatabase } from './harness.ts';

beforeEach(resetDatabase);
afterAll(closeHarness);

type Reply = { id: string; title: string; body: string };
const listOf = async (actor: Awaited<ReturnType<typeof createActor>>) =>
  ((await request('/me/saved-replies', { actor })).json() as { replies: Reply[] }).replies;

describe('saved replies', () => {
  test('kept under a name, listed by name, changed, and forgotten', async () => {
    const me = await createActor('Me');
    expect(await listOf(me)).toEqual([]);
    const add = (title: string, body: string) =>
      request('/me/saved-replies', { method: 'POST', actor: me, payload: { title, body } });
    const thanks = (await add('  Thanks ', ' Thanks, fixed in the next release. ')).json() as {
      reply: Reply;
    };
    expect(thanks.reply).toMatchObject({
      title: 'Thanks',
      body: 'Thanks, fixed in the next release.',
    });
    await add('Repro steps', 'Could you share the steps to reproduce?');
    expect((await listOf(me)).map((r) => r.title)).toEqual(['Repro steps', 'Thanks']);

    const changed = await request(`/me/saved-replies/${thanks.reply.id}`, {
      method: 'PATCH',
      actor: me,
      payload: { body: 'Thanks! Fixed in 2.4.' },
    });
    expect((changed.json() as { reply: Reply }).reply).toMatchObject({
      title: 'Thanks',
      body: 'Thanks! Fixed in 2.4.',
    });
    expect(
      (await request(`/me/saved-replies/${thanks.reply.id}`, { method: 'DELETE', actor: me }))
        .statusCode,
    ).toBe(204);
    expect((await listOf(me)).map((r) => r.title)).toEqual(['Repro steps']);
  });

  test('yours alone: someone else’s are not listed, changed or forgotten', async () => {
    const me = await createActor('Me');
    const other = await createActor('Other');
    const { reply } = (
      await request('/me/saved-replies', {
        method: 'POST',
        actor: me,
        payload: { title: 'Mine', body: 'My words' },
      })
    ).json() as { reply: Reply };
    expect(await listOf(other)).toEqual([]);
    const theirs = `/me/saved-replies/${reply.id}`;
    expect(
      (await request(theirs, { method: 'PATCH', actor: other, payload: { title: 'Taken' } }))
        .statusCode,
    ).toBe(404);
    expect((await request(theirs, { method: 'DELETE', actor: other })).statusCode).toBe(404);
    expect((await listOf(me))[0]?.title).toBe('Mine');
  });

  test('refused: empty, too long, a made-up id, signed out', async () => {
    const me = await createActor('Me');
    const add = (payload: unknown) =>
      request('/me/saved-replies', { method: 'POST', actor: me, payload });
    expect((await add({ title: ' ', body: 'Words' })).statusCode).toBe(400);
    expect((await add({ title: 'Name', body: '' })).statusCode).toBe(400);
    expect((await add({ title: 'x'.repeat(61), body: 'Words' })).statusCode).toBe(400);
    expect(
      (await request('/me/saved-replies/nope', { method: 'DELETE', actor: me })).statusCode,
    ).toBe(404);
    expect((await request('/me/saved-replies')).statusCode).toBe(401);
  });

  test(`at most ${SAVED_REPLIES_MAX}`, async () => {
    const me = await createActor('Me');
    const { ownerDb } = await getHarness();
    await ownerDb.insert(savedReplies).values(
      Array.from({ length: SAVED_REPLIES_MAX }, (_, n) => ({
        userId: me.id,
        title: `Reply ${n}`,
        body: 'Words',
      })),
    );
    const more = await request('/me/saved-replies', {
      method: 'POST',
      actor: me,
      payload: { title: 'One more', body: 'Words' },
    });
    expect(more.statusCode).toBe(400);
  });
});
