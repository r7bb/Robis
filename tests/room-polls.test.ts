import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, roomPolls, roomPollVotes, subscribeToEvents } from '@robis/database';
import { ROOM_POLL_OPTIONS_MAX, type ServerEvent } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import postgres from 'postgres';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
  TEST_URL,
} from './harness.ts';

/**
 * Polls in chat rooms: a member starts one with a question and two to ten
 * answers; it lands in the room as a message; everyone in the room votes,
 * changes or takes back their vote while it is open, and sees who chose
 * what; its creator alone closes it early; and votes reach the room live
 * on its existing events, by ids only.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Option = { id: string; label: string; votes: number; voterIds: string[]; mine: boolean };
type Poll = {
  multiple: boolean;
  closesAt: string | null;
  closedAt: string | null;
  closed: boolean;
  voters: number;
  options: Option[];
};

async function room() {
  const owner = await createActor('Owner');
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, ana, 'MEMBER');
  await addMember(owner, workspace.id, ben, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const made = await request(`${ws}/channels`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'design' },
  });
  const channelId = made.json().channel.id as string;
  const start = (actor: Actor, payload: Record<string, unknown>) =>
    request(`${ws}/channels/${channelId}/polls`, { method: 'POST', actor, payload });
  const vote = (actor: Actor, messageId: string, optionIds: string[]) =>
    request(`${ws}/messages/${messageId}/poll/vote`, {
      method: 'PUT',
      actor,
      payload: { optionIds },
    });
  const close = (actor: Actor, messageId: string) =>
    request(`${ws}/messages/${messageId}/poll/close`, { method: 'POST', actor });
  /** The poll as `actor` finds it in the room's history. */
  const seen = async (actor: Actor, messageId: string) => {
    const page = await request(`${ws}/channels/${channelId}/messages`, { actor });
    expect(page.statusCode).toBe(200);
    const found = (page.json().messages as { id: string; body: string; poll: Poll | null }[]).find(
      (message) => message.id === messageId,
    );
    return found!;
  };
  /** A poll started by Ana; its message id and answers. */
  const asked = async (extra: Record<string, unknown> = {}) => {
    const response = await start(ana, {
      question: 'Which day for the review?',
      options: ['Tuesday', 'Thursday', 'Friday'],
      ...extra,
    });
    expect(response.statusCode).toBe(201);
    const body = response.json() as { message: { id: string }; poll: Poll };
    return { id: body.message.id, poll: body.poll, options: body.poll.options };
  };
  return {
    owner,
    ana,
    ben,
    workspaceId: workspace.id,
    ws,
    channelId,
    start,
    vote,
    close,
    seen,
    asked,
  };
}

describe('starting a poll', () => {
  test('lands in the room as a message whose words are the question', async () => {
    const { ben, asked, seen } = await room();
    const { id, poll } = await asked({ multiple: true });
    expect(poll).toMatchObject({ multiple: true, closed: false, closesAt: null, voters: 0 });
    expect(poll.options.map((option) => option.label)).toEqual(['Tuesday', 'Thursday', 'Friday']);

    const message = await seen(ben, id);
    expect(message.body).toBe('Which day for the review?');
    expect(message.poll?.options.map((option) => option.label)).toEqual([
      'Tuesday',
      'Thursday',
      'Friday',
    ]);
  });

  test('a plain message has no poll', async () => {
    const { ana, ws, channelId, seen } = await room();
    const sent = await request(`${ws}/channels/${channelId}/messages`, {
      method: 'POST',
      actor: ana,
      payload: { body: 'Just words' },
    });
    expect((await seen(ana, sent.json().message.id)).poll).toBeNull();
  });

  test('too few, too many, blank or repeated answers are refused, and nothing is posted', async () => {
    const { ana, start, ws, channelId } = await room();
    const question = 'Lunch?';
    const many = Array.from({ length: ROOM_POLL_OPTIONS_MAX + 1 }, (_, i) => `Place ${i}`);
    for (const options of [['Only one'], many, ['Yes', '  '], ['Yes', 'yes']]) {
      expect((await start(ana, { question, options })).statusCode).toBe(400);
    }
    expect((await start(ana, { question: '   ', options: ['A', 'B'] })).statusCode).toBe(400);
    const page = await request(`${ws}/channels/${channelId}/messages`, { actor: ana });
    expect(page.json().messages).toEqual([]);
  });

  test('a closing time must be ahead and within the month', async () => {
    const { ana, start } = await room();
    const options = ['A', 'B'];
    const past = new Date(Date.now() - 60_000).toISOString();
    const far = new Date(Date.now() + 31 * 86_400_000).toISOString();
    const soon = new Date(Date.now() + 3_600_000).toISOString();
    const refused = await start(ana, { question: 'When?', options, closesAt: past });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('bad_closing_time');
    expect((await start(ana, { question: 'When?', options, closesAt: far })).statusCode).toBe(400);
    const made = await start(ana, { question: 'When?', options, closesAt: soon });
    expect(made.statusCode).toBe(201);
    expect(new Date(made.json().poll.closesAt).toISOString()).toBe(soon);
  });

  test('a stranger cannot start one, nor see the room', async () => {
    const { start } = await room();
    const stranger = await createActor('Stranger');
    expect((await start(stranger, { question: 'Hi?', options: ['A', 'B'] })).statusCode).toBe(404);
  });

  test('its question cannot be edited afterwards', async () => {
    const { ana, ws, asked } = await room();
    const { id } = await asked();
    const edit = await request(`${ws}/messages/${id}`, {
      method: 'PATCH',
      actor: ana,
      payload: { body: 'Which week?' },
    });
    expect(edit.statusCode).toBe(409);
    expect(edit.json().error).toBe('poll_question_fixed');
  });
});

describe('voting', () => {
  test('one answer each: picked, moved, taken back; everyone sees who chose what', async () => {
    const { ana, ben, owner, vote, seen, asked } = await room();
    const { id, options } = await asked();
    const [tuesday, thursday] = options;

    const first = await vote(ben, id, [tuesday!.id]);
    expect(first.statusCode).toBe(200);
    expect(first.json().poll.options[0]).toMatchObject({
      votes: 1,
      voterIds: [ben.id],
      mine: true,
    });
    await vote(owner, id, [tuesday!.id]);

    // Ana sees both, and that neither pick is hers.
    let poll = (await seen(ana, id)).poll!;
    expect(poll.voters).toBe(2);
    expect(poll.options[0]).toMatchObject({ votes: 2, voterIds: [ben.id, owner.id], mine: false });

    // Ben moves his vote; it is not counted twice.
    await vote(ben, id, [thursday!.id]);
    poll = (await seen(ben, id)).poll!;
    expect(poll.options.map((option) => option.votes)).toEqual([1, 1, 0]);
    expect(poll.options[1]).toMatchObject({ voterIds: [ben.id], mine: true });
    expect(poll.voters).toBe(2);

    // And takes it back.
    const back = await vote(ben, id, []);
    expect(back.json().poll.voters).toBe(1);
    expect(back.json().poll.options.every((option: Option) => !option.mine)).toBe(true);
  });

  test('more than one answer only where the poll allows it', async () => {
    const one = await room();
    const single = await one.asked();
    const two = [single.options[0]!.id, single.options[2]!.id];
    const refused = await one.vote(one.ben, single.id, two);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('bad_picks');

    const multi = await one.asked({ multiple: true });
    const picks = [multi.options[0]!.id, multi.options[2]!.id];
    const answer = await one.vote(one.ben, multi.id, picks);
    expect(answer.statusCode).toBe(200);
    const poll = answer.json().poll as Poll;
    expect(poll.voters).toBe(1);
    expect(poll.options.map((option) => option.votes)).toEqual([1, 0, 1]);
  });

  test('an answer from another poll is refused', async () => {
    const { ben, vote, asked } = await room();
    const first = await asked();
    const second = await asked();
    const wrong = await vote(ben, first.id, [second.options[0]!.id]);
    expect(wrong.statusCode).toBe(400);
    const { db } = await getHarness();
    expect(await db.select().from(roomPollVotes)).toEqual([]);
  });

  test('a message that is no poll, or a stranger, is a 404', async () => {
    const { ana, ben, ws, channelId, vote, asked } = await room();
    const { id, options } = await asked();
    const sent = await request(`${ws}/channels/${channelId}/messages`, {
      method: 'POST',
      actor: ana,
      payload: { body: 'Not a poll' },
    });
    expect((await vote(ben, sent.json().message.id, [options[0]!.id])).statusCode).toBe(404);
    expect((await vote(ben, 'not-an-id', [])).statusCode).toBe(404);
    const stranger = await createActor('Stranger');
    expect((await vote(stranger, id, [options[0]!.id])).statusCode).toBe(404);
  });

  test('a poll in another workspace is not found from this one', async () => {
    const { ben, workspaceId, asked } = await room();
    const { id, options } = await asked();
    const elsewhere = await createWorkspace(ben, 'Elsewhere');
    expect(elsewhere.id).not.toBe(workspaceId);
    const response = await request(`/workspaces/${elsewhere.id}/messages/${id}/poll/vote`, {
      method: 'PUT',
      actor: ben,
      payload: { optionIds: [options[0]!.id] },
    });
    expect(response.statusCode).toBe(404);
  });
});

describe('closing', () => {
  test('someone who may take down any message can close it too', async () => {
    const { owner, close, asked } = await room();
    const { id } = await asked();
    const closed = await close(owner, id);
    expect(closed.statusCode).toBe(200);
    expect(closed.json().poll).toMatchObject({ closed: true });
  });

  test('its creator closes it; then nobody can vote, and votes stay as they were', async () => {
    const { ana, ben, owner, workspaceId, vote, close, seen, asked } = await room();
    const { id, options } = await asked();
    await vote(ben, id, [options[1]!.id]);

    // Not another member who may not take down messages.
    const refused = await close(ben, id);
    expect(refused.statusCode).toBe(403);

    const closed = await close(ana, id);
    expect(closed.statusCode).toBe(200);
    expect(closed.json().poll).toMatchObject({ closed: true, voters: 1 });
    expect(closed.json().poll.closedAt).toEqual(expect.any(String));

    const late = await vote(owner, id, [options[0]!.id]);
    expect(late.statusCode).toBe(409);
    expect(late.json().error).toBe('poll_closed');
    expect((await vote(ben, id, [])).statusCode).toBe(409);
    expect((await seen(owner, id)).poll).toMatchObject({ closed: true, voters: 1 });

    // Closed once: again changes nothing, and the trail says it once.
    expect((await close(ana, id)).statusCode).toBe(200);
    const { db } = await getHarness();
    const trail = await db
      .select({ eventType: auditEvents.eventType, entityId: auditEvents.entityId })
      .from(auditEvents)
      .where(
        and(eq(auditEvents.workspaceId, workspaceId), eq(auditEvents.eventType, 'poll.closed')),
      );
    expect(trail).toEqual([{ eventType: 'poll.closed', entityId: id }]);
  });

  test('a poll whose closing time has come takes no more votes', async () => {
    const { ben, vote, seen, asked } = await room();
    const closesAt = new Date(Date.now() + 3_600_000).toISOString();
    const { id, options } = await asked({ closesAt });
    expect((await vote(ben, id, [options[0]!.id])).statusCode).toBe(200);

    const { ownerDb } = await getHarness();
    await ownerDb
      .update(roomPolls)
      .set({ closesAt: new Date(Date.now() - 1000) })
      .where(eq(roomPolls.messageId, id));

    expect((await vote(ben, id, [options[1]!.id])).statusCode).toBe(409);
    expect((await seen(ben, id)).poll).toMatchObject({ closed: true, closedAt: null, voters: 1 });
  });

  test('deleting the message takes the poll and its votes with it', async () => {
    const { ana, ben, ws, vote, asked } = await room();
    const { id, options } = await asked();
    await vote(ben, id, [options[0]!.id]);
    expect(
      (await request(`${ws}/messages/${id}`, { method: 'DELETE', actor: ana })).statusCode,
    ).toBe(204);
    const { db } = await getHarness();
    expect(await db.select().from(roomPolls)).toEqual([]);
    expect(await db.select().from(roomPollVotes)).toEqual([]);
  });
});

describe('live', () => {
  test('starting, voting and closing reach the room on its own events, by ids only', async () => {
    const { ana, ben, channelId, vote, close, asked } = await room();
    const listener = postgres(TEST_URL, { max: 1, onnotice: () => {} });
    const heard: ServerEvent[] = [];
    const stop = await subscribeToEvents(listener, (event) => heard.push(event));
    try {
      const { id, options } = await asked();
      await vote(ben, id, [options[0]!.id]);
      await close(ana, id);
      // NOTIFY arrives on its own connection, a moment after the commit.
      for (let tries = 0; tries < 50 && heard.length < 3; tries += 1) {
        await Bun.sleep(20);
      }
      const ours = heard.filter((event) => 'messageId' in event && event.messageId === id);
      expect(ours.map((event) => event.type)).toEqual([
        'message.created',
        'message.reacted',
        'message.updated',
      ]);
      for (const event of ours) {
        expect(event).toMatchObject({ channelId });
        expect(JSON.stringify(event)).not.toContain('Tuesday');
      }
    } finally {
      await stop();
      await listener.end();
    }
  });
});
