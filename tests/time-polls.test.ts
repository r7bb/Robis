import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, notifications, timePolls } from '@robis/database';
import { TIME_POLL_OPTIONS_MAX } from '@robis/shared';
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
 * "Find a time" polls: a member offers candidate times to people in the
 * workspace, the people asked say Yes, If need be or No to each, and the
 * maker or an admin makes the meeting at one, through the same path as a
 * meeting scheduled by hand. Only the people asked see a poll; only
 * people in the workspace today count.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const HOUR = 3_600_000;

/** A whole hour `hours` from now, so two of them never fall in the same minute. */
function inHours(hours: number): string {
  const at = new Date(Date.now() + hours * HOUR);
  at.setUTCMinutes(0, 0, 0);
  return at.toISOString();
}

type Option = { id: string; startsAt: string; yes: number; maybe: number; no: number };
type Poll = {
  id: string;
  title: string;
  note: string | null;
  durationMinutes: number;
  closedAt: string | null;
  meetingId: string | null;
  options: Option[];
  people: { id: string; name: string; answered: boolean }[];
  myAnswers: { optionId: string; answer: string }[];
  asked: boolean;
  canClose: boolean;
};

/** A group: its owner, Ana who makes polls, Ben and Cleo, a guest, an agent and someone elsewhere. */
async function group() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  const ws = `/workspaces/${workspace.id}`;
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  const cleo = await createActor('Cleo');
  const guest = await createActor('Guest');
  const stranger = await createActor('Stranger');
  for (const member of [ana, ben, cleo]) await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  await createWorkspace(stranger, 'Elsewhere');
  const made = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Diary bot', role: 'MEMBER' },
  });
  expect(made.statusCode).toBe(201);
  const agent = {
    id: made.json().agent.id as string,
    headers: { authorization: `Bearer ${made.json().token.secret}` },
  };
  return { workspaceId: workspace.id, ws, owner, ana, ben, cleo, guest, stranger, agent };
}

type Group = Awaited<ReturnType<typeof group>>;

const pollBody = (s: Group, extra: Record<string, unknown> = {}) => ({
  title: 'Planning day',
  note: 'Bring the budget',
  durationMinutes: 60,
  timeZone: 'Europe/London',
  options: [inHours(48), inHours(24), inHours(72)],
  peopleIds: [s.ben.id, s.guest.id],
  ...extra,
});

async function makePoll(s: Group, actor: Actor = s.ana, extra: Record<string, unknown> = {}) {
  const made = await request(`${s.ws}/time-polls`, {
    method: 'POST',
    actor,
    payload: pollBody(s, extra),
  });
  expect(made.statusCode).toBe(201);
  return made.json().poll as Poll;
}

async function listed(s: Group, actor: Actor): Promise<Poll[]> {
  const read = await request(`${s.ws}/time-polls`, { actor });
  expect(read.statusCode).toBe(200);
  return read.json().polls as Poll[];
}

const answer = (s: Group, actor: Actor, pollId: string, answers: object[]) =>
  request(`${s.ws}/time-polls/${pollId}/answers`, {
    method: 'PUT',
    actor,
    payload: { answers },
  });

const act = (s: Group, actor: Actor, pollId: string, what: 'schedule' | 'close', body = {}) =>
  request(`${s.ws}/time-polls/${pollId}/${what}`, { method: 'POST', actor, payload: body });

async function trail(eventType: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ payload: auditEvents.payload })
    .from(auditEvents)
    .where(eq(auditEvents.eventType, eventType));
  return rows.map((row) => JSON.parse(String(row.payload)) as Record<string, unknown>);
}

async function noticesOf(userId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ entityType: notifications.entityType, payload: notifications.payload })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.kind, 'meeting')));
  return rows.map((row) => ({ ...row, payload: JSON.parse(row.payload) }));
}

describe('making a poll', () => {
  test('offers times soonest first to the maker and the people named, who are told', async () => {
    const s = await group();
    const poll = await makePoll(s);
    expect(poll.options.map((o) => o.startsAt)).toEqual([inHours(24), inHours(48), inHours(72)]);
    expect(poll.people.map((p) => p.name)).toEqual(['Ana', 'Ben', 'Guest']);
    expect(poll).toMatchObject({ asked: true, canClose: true, closedAt: null, meetingId: null });

    // Only the people asked see it: not Cleo, nor the owner.
    expect((await listed(s, s.ben)).map((p) => p.id)).toEqual([poll.id]);
    expect((await listed(s, s.guest)).map((p) => p.canClose)).toEqual([false]);
    expect(await listed(s, s.cleo)).toEqual([]);
    expect(await listed(s, s.owner)).toEqual([]);

    expect(await trail('time_poll.created')).toEqual([
      { title: 'Planning day', times: 3, asked: 2 },
    ]);
    expect(await noticesOf(s.ben.id)).toEqual([
      {
        entityType: 'time_poll',
        payload: { pollId: poll.id, title: 'Planning day', change: 'poll' },
      },
    ]);
    expect(await noticesOf(s.ana.id)).toEqual([]);
  });

  test.each([
    ['one time', () => ({ options: [inHours(24)] }), 'validation_failed'],
    [
      `more than ${TIME_POLL_OPTIONS_MAX} times`,
      () => ({
        options: Array.from({ length: TIME_POLL_OPTIONS_MAX + 1 }, (_, i) => inHours(i + 2)),
      }),
      'validation_failed',
    ],
    ['the same time twice', () => ({ options: [inHours(24), inHours(24)] }), 'validation_failed'],
    ['a time already past', () => ({ options: [inHours(24), inHours(-2)] }), 'time_in_past'],
  ])('refuses %s', async (_name, extra, code) => {
    const s = await group();
    const refused = await request(`${s.ws}/time-polls`, {
      method: 'POST',
      actor: s.ana,
      payload: pollBody(s, extra()),
    });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe(code);
  });

  test('refuses asking someone outside the workspace, or an agent', async () => {
    const s = await group();
    for (const id of [s.stranger.id, s.agent.id, crypto.randomUUID()]) {
      const refused = await request(`${s.ws}/time-polls`, {
        method: 'POST',
        actor: s.ana,
        payload: pollBody(s, { peopleIds: [s.ben.id, id] }),
      });
      expect(refused.statusCode).toBe(400);
      expect(refused.json().error).toBe('person_not_found');
    }
    expect(await listed(s, s.ana)).toEqual([]);
  });

  test('a guest may not make one, nor an agent', async () => {
    const s = await group();
    const byGuest = await request(`${s.ws}/time-polls`, {
      method: 'POST',
      actor: s.guest,
      payload: pollBody(s),
    });
    expect(byGuest.statusCode).toBe(403);
    const byAgent = await request(`${s.ws}/time-polls`, {
      method: 'POST',
      headers: s.agent.headers,
      payload: pollBody(s),
    });
    expect(byAgent.statusCode).toBe(403);
  });
});

describe('answering', () => {
  test('each answers for themselves; again overwrites; a time left out keeps its answer', async () => {
    const s = await group();
    const poll = await makePoll(s);
    const [first, second, third] = poll.options.map((o) => o.id);
    const given = await answer(s, s.ben, poll.id, [
      { optionId: first, answer: 'yes' },
      { optionId: second, answer: 'no' },
    ]);
    expect(given.statusCode).toBe(200);
    expect(
      (await answer(s, s.guest, poll.id, [{ optionId: first, answer: 'maybe' }])).statusCode,
    ).toBe(200);
    const again = await answer(s, s.ben, poll.id, [
      { optionId: second, answer: 'maybe' },
      { optionId: third, answer: 'yes' },
    ]);
    const asBen = again.json().poll as Poll;
    const byOption = new Map(asBen.myAnswers.map((one) => [one.optionId, one.answer]));
    expect([first, second, third].map((id) => byOption.get(id!))).toEqual(['yes', 'maybe', 'yes']);
    expect(asBen.options.map(({ yes, maybe, no }) => [yes, maybe, no])).toEqual([
      [1, 1, 0],
      [0, 1, 0],
      [1, 0, 0],
    ]);
    // Two of the three asked have answered; the maker has not.
    expect(asBen.people.map((p) => [p.name, p.answered])).toEqual([
      ['Ana', false],
      ['Ben', true],
      ['Guest', true],
    ]);
    // Nobody else's answers are shown to Ana, only the counts.
    expect((await listed(s, s.ana))[0]?.myAnswers).toEqual([]);
  });

  test('someone not asked finds nothing; an admin not asked may not answer; an agent is refused', async () => {
    const s = await group();
    const poll = await makePoll(s);
    const one = [{ optionId: poll.options[0]!.id, answer: 'yes' }];
    expect((await answer(s, s.cleo, poll.id, one)).statusCode).toBe(404);
    const byOwner = await answer(s, s.owner, poll.id, one);
    expect(byOwner.statusCode).toBe(403);
    const byAgent = await request(`${s.ws}/time-polls/${poll.id}/answers`, {
      method: 'PUT',
      headers: s.agent.headers,
      payload: { answers: one },
    });
    expect(byAgent.statusCode).toBe(403);
  });

  test('a time of another poll is refused, to answer or to schedule', async () => {
    const s = await group();
    const poll = await makePoll(s);
    const other = await makePoll(s, s.ana, { title: 'Other' });
    const stray = other.options[0]!.id;
    const answered = await answer(s, s.ben, poll.id, [{ optionId: stray, answer: 'yes' }]);
    expect(answered.statusCode).toBe(400);
    expect(answered.json().error).toBe('option_not_found');
    const scheduled = await act(s, s.ana, poll.id, 'schedule', { optionId: stray });
    expect(scheduled.statusCode).toBe(400);
    expect(scheduled.json().error).toBe('option_not_found');
  });

  test('a closed poll takes no more answers', async () => {
    const s = await group();
    const poll = await makePoll(s);
    expect((await act(s, s.ana, poll.id, 'close')).statusCode).toBe(200);
    const late = await answer(s, s.ben, poll.id, [
      { optionId: poll.options[0]!.id, answer: 'yes' },
    ]);
    expect(late.statusCode).toBe(409);
    expect(late.json().error).toBe('poll_closed');
  });

  test('someone who left counts no more, among the answers or the people', async () => {
    const s = await group();
    const poll = await makePoll(s);
    const first = poll.options[0]!.id;
    await answer(s, s.ben, poll.id, [{ optionId: first, answer: 'yes' }]);
    await answer(s, s.guest, poll.id, [{ optionId: first, answer: 'yes' }]);
    const removed = await request(`${s.ws}/members/${s.ben.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
    const [now] = await listed(s, s.ana);
    expect(now?.options[0]).toMatchObject({ yes: 1 });
    expect(now?.people.map((p) => p.name)).toEqual(['Ana', 'Guest']);
  });
});

describe('scheduling', () => {
  test('makes the meeting at that time with the poll’s people, closes the poll, and tells them', async () => {
    const s = await group();
    const poll = await makePoll(s);
    const chosen = poll.options[1]!;
    const done = await act(s, s.ana, poll.id, 'schedule', { optionId: chosen.id });
    expect(done.statusCode).toBe(200);
    const closed = done.json().poll as Poll;
    expect(closed.closedAt).not.toBeNull();
    expect(closed.meetingId).not.toBeNull();

    const meetings = (await request(`${s.ws}/meetings`, { actor: s.ben })).json().meetings as {
      id: string;
      title: string;
      agenda: string | null;
      startsAt: string;
      durationMinutes: number;
      timeZone: string;
      organizerId: string;
      attendees: { name: string; response: string }[];
    }[];
    expect(meetings).toHaveLength(1);
    expect(meetings[0]).toMatchObject({
      id: closed.meetingId,
      title: 'Planning day',
      agenda: 'Bring the budget',
      startsAt: chosen.startsAt,
      durationMinutes: 60,
      timeZone: 'Europe/London',
      organizerId: s.ana.id,
    });
    expect(meetings[0]?.attendees.map((a) => [a.name, a.response])).toEqual([
      ['Ana', 'yes'],
      ['Ben', 'pending'],
      ['Guest', 'pending'],
    ]);
    expect(await trail('time_poll.scheduled')).toEqual([
      { title: 'Planning day', startsAt: chosen.startsAt, meetingId: closed.meetingId },
    ]);
    expect((await noticesOf(s.ben.id)).map((n) => n.payload.change)).toEqual(['poll', 'scheduled']);

    const twice = await act(s, s.ana, poll.id, 'schedule', { optionId: chosen.id });
    expect(twice.statusCode).toBe(409);
    expect(twice.json().error).toBe('poll_closed');
    expect((await request(`${s.ws}/meetings`, { actor: s.ana })).json().meetings).toHaveLength(1);
  });

  test('an admin may schedule; someone asked who did not make it may not', async () => {
    const s = await group();
    const poll = await makePoll(s);
    const optionId = poll.options[0]!.id;
    expect((await act(s, s.ben, poll.id, 'schedule', { optionId })).statusCode).toBe(403);
    const byOwner = await act(s, s.owner, poll.id, 'schedule', { optionId });
    expect(byOwner.statusCode).toBe(200);
    expect(byOwner.json().poll).toMatchObject({ asked: false, canClose: true });
  });
});

describe('closing and deleting', () => {
  test('the maker closes without a meeting; closed twice is a conflict; it stays listed a while', async () => {
    const s = await group();
    const poll = await makePoll(s);
    const closed = await act(s, s.ana, poll.id, 'close');
    expect(closed.json().poll).toMatchObject({ meetingId: null });
    expect(closed.json().poll.closedAt).not.toBeNull();
    expect((await act(s, s.ana, poll.id, 'close')).statusCode).toBe(409);
    expect(await trail('time_poll.closed')).toEqual([{ title: 'Planning day' }]);
    expect((await listed(s, s.ben)).map((p) => p.id)).toEqual([poll.id]);

    // Closed more than a fortnight ago, it is no longer listed.
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(timePolls)
      .set({ closedAt: new Date(Date.now() - 15 * 24 * HOUR) })
      .where(eq(timePolls.id, poll.id));
    expect(await listed(s, s.ben)).toEqual([]);
  });

  test('only the maker or an admin deletes it, and its notices go with it', async () => {
    const s = await group();
    const poll = await makePoll(s);
    const path = `${s.ws}/time-polls/${poll.id}`;
    expect((await request(path, { method: 'DELETE', actor: s.ben })).statusCode).toBe(403);
    expect((await request(path, { method: 'DELETE', actor: s.cleo })).statusCode).toBe(404);
    expect((await act(s, s.ben, poll.id, 'close')).statusCode).toBe(403);
    expect((await request(path, { method: 'DELETE', actor: s.owner })).statusCode).toBe(204);
    expect(await listed(s, s.ana)).toEqual([]);
    expect(await noticesOf(s.ben.id)).toEqual([]);
    expect(await trail('time_poll.deleted')).toEqual([{ title: 'Planning day' }]);
  });

  test('a poll of another workspace, or none, is not found', async () => {
    const s = await group();
    const poll = await makePoll(s);
    const elsewhere = await createWorkspace(s.ana, 'Elsewhere too');
    const wrong = `/workspaces/${elsewhere.id}/time-polls/${poll.id}`;
    expect((await request(wrong, { method: 'DELETE', actor: s.ana })).statusCode).toBe(404);
    const none = `${s.ws}/time-polls/not-a-poll/close`;
    expect((await request(none, { method: 'POST', actor: s.ana })).statusCode).toBe(404);
    const stranger = await request(`${s.ws}/time-polls`, { actor: s.stranger });
    expect(stranger.statusCode).toBe(404);
  });
});
