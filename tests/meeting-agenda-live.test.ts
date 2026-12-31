import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, meetingAgendaItems, meetings } from '@robis/database';
import { and, asc, eq } from 'drizzle-orm';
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
 * Running a meeting's agenda in the meeting: the chair starts the first
 * item, moves on, finishes and starts again, each item keeping when it
 * started and ended. Its organiser or an admin runs it, never an agent;
 * everyone who reads the meeting sees which item runs.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Item = { id: string; title: string; startedAt: string | null; endedAt: string | null };
type Agenda = { items: Item[]; running: { itemId: string; startedAt: string } | null };

/** A meeting with its organiser, the owner, Ana and a guest, an agent, and three items. */
async function meeting() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  const ws = `/workspaces/${workspace.id}`;
  const organiser = await createActor('Organiser');
  const ana = await createActor('Ana');
  const guest = await createActor('Guest');
  for (const member of [organiser, ana]) await addMember(owner, workspace.id, member, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const made = await request(`${ws}/meetings`, {
    method: 'POST',
    actor: organiser,
    payload: {
      title: 'Board, 14 January',
      startsAt: new Date(Date.now() + 3_600_000),
      durationMinutes: 60,
    },
  });
  expect(made.statusCode).toBe(201);
  const meetingId = made.json().meeting.id as string;
  const bot = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Minute bot', role: 'MEMBER' },
  });
  expect(bot.statusCode).toBe(201);
  const agenda = `${ws}/meetings/${meetingId}/agenda`;
  const set = await request(agenda, {
    method: 'PUT',
    actor: organiser,
    payload: {
      items: [
        { title: 'Apologies', minutes: 5 },
        { title: 'Accounts', minutes: 20 },
        { title: 'Any other business' },
      ],
    },
  });
  expect(set.statusCode).toBe(200);
  return {
    workspaceId: workspace.id,
    ws,
    meetingId,
    agenda,
    owner,
    organiser,
    ana,
    guest,
    agentId: bot.json().agent.id as string,
    agentHeaders: { authorization: `Bearer ${bot.json().token.secret}` },
    items: (set.json() as Agenda).items,
  };
}

type Meeting = Awaited<ReturnType<typeof meeting>>;

const step = (m: Meeting, actor: Actor, action: string) =>
  request(`${m.agenda}/step`, { method: 'POST', actor, payload: { action } });

async function stepped(m: Meeting, action: string): Promise<Agenda> {
  const answer = await step(m, m.organiser, action);
  expect(answer.statusCode).toBe(200);
  return answer.json() as Agenda;
}

const times = (agenda: Agenda) =>
  agenda.items.map((item) => [item.startedAt !== null, item.endedAt !== null]);

const ms = (iso: string | null) => Date.parse(iso ?? '');

describe('running the agenda', () => {
  test('start, next, finish and start again, each item keeping its times in order', async () => {
    const m = await meeting();
    expect((await request(m.agenda, { actor: m.ana })).json()).toMatchObject({ running: null });

    const started = await stepped(m, 'start');
    expect(times(started)).toEqual([
      [true, false],
      [false, false],
      [false, false],
    ]);
    expect(started.running).toEqual({
      itemId: m.items[0]!.id,
      startedAt: started.items[0]!.startedAt!,
    });

    const next = await stepped(m, 'next');
    expect(times(next)).toEqual([
      [true, true],
      [true, false],
      [false, false],
    ]);
    const [first, second] = next.items;
    // The first ends at the very moment the second starts.
    expect(ms(first!.startedAt)).toBeLessThanOrEqual(ms(first!.endedAt));
    expect(first!.endedAt).toBe(second!.startedAt);

    const finished = await stepped(m, 'finish');
    expect(times(finished)).toEqual([
      [true, true],
      [true, true],
      [false, false],
    ]);
    expect(finished.running).toBeNull();
    expect(ms(finished.items[1]!.endedAt)).toBeGreaterThanOrEqual(ms(second!.startedAt));

    // Everyone who reads the meeting sees the same.
    for (const reader of [m.ana, m.guest]) {
      const seen = (await request(m.agenda, { actor: reader })).json() as Agenda;
      expect(times(seen)).toEqual(times(finished));
    }

    const reset = await stepped(m, 'reset');
    expect(times(reset)).toEqual([
      [false, false],
      [false, false],
      [false, false],
    ]);
    expect((await stepped(m, 'start')).running?.itemId).toBe(m.items[0]!.id);

    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.entityId, m.meetingId),
          eq(auditEvents.eventType, 'meeting.agenda_step'),
        ),
      )
      .orderBy(asc(auditEvents.createdAt));
    expect(trail.map((row) => JSON.parse(String(row.payload)))).toEqual(
      ['start', 'next', 'finish', 'reset', 'start'].map((action) => ({
        title: 'Board, 14 January',
        action,
      })),
    );
  });

  test('next past the last item only ends it, and nothing runs after', async () => {
    const m = await meeting();
    await stepped(m, 'start');
    await stepped(m, 'next');
    const last = await stepped(m, 'next');
    expect(last.running?.itemId).toBe(m.items[2]!.id);
    const after = await stepped(m, 'next');
    expect(times(after)).toEqual([
      [true, true],
      [true, true],
      [true, true],
    ]);
    expect(after.running).toBeNull();
    const again = await step(m, m.organiser, 'next');
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('agenda_not_running');
  });

  test('starting twice is refused, and so are next and finish before it starts', async () => {
    const m = await meeting();
    for (const action of ['next', 'finish']) {
      const refused = await step(m, m.organiser, action);
      expect(refused.statusCode).toBe(409);
      expect(refused.json().error).toBe('agenda_not_running');
    }
    await stepped(m, 'start');
    const twice = await step(m, m.organiser, 'start');
    expect(twice.statusCode).toBe(409);
    expect(twice.json().error).toBe('agenda_running');
    await stepped(m, 'finish');
    const stopped = await step(m, m.organiser, 'start');
    expect(stopped.statusCode).toBe(409);
    expect(stopped.json().error).toBe('agenda_running');
  });

  test('an agenda without items, or an unknown step, is refused', async () => {
    const m = await meeting();
    await request(m.agenda, { method: 'PUT', actor: m.organiser, payload: { items: [] } });
    const empty = await step(m, m.organiser, 'start');
    expect(empty.statusCode).toBe(409);
    expect(empty.json().error).toBe('agenda_empty');
    const unknown = await step(m, m.organiser, 'pause');
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json().error).toBe('validation_failed');
  });

  test('a cancelled meeting is refused', async () => {
    const m = await meeting();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetings)
      .set({ canceledAt: new Date() })
      .where(eq(meetings.id, m.meetingId));
    const refused = await step(m, m.organiser, 'start');
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('meeting_canceled');
  });

  test('an admin may run it; a member, a guest or an agent may not', async () => {
    const m = await meeting();
    for (const outsider of [m.ana, m.guest]) {
      expect((await step(m, outsider, 'start')).statusCode).toBe(403);
    }
    const { ownerDb } = await getHarness();
    // Even an agent that organises the meeting.
    await ownerDb
      .update(meetings)
      .set({ organizerId: m.agentId })
      .where(eq(meetings.id, m.meetingId));
    const bot = await request(`${m.agenda}/step`, {
      method: 'POST',
      headers: m.agentHeaders,
      payload: { action: 'start' },
    });
    expect(bot.statusCode).toBe(403);
    expect((await step(m, m.owner, 'start')).statusCode).toBe(200);
  });

  test('a meeting of another workspace is not found', async () => {
    const m = await meeting();
    const elsewhere = await createWorkspace(m.organiser, 'Elsewhere');
    const wrong = await request(`/workspaces/${elsewhere.id}/meetings/${m.meetingId}/agenda/step`, {
      method: 'POST',
      actor: m.organiser,
      payload: { action: 'start' },
    });
    expect(wrong.statusCode).toBe(404);
    const none = await request(`${m.ws}/meetings/nope/agenda/step`, {
      method: 'POST',
      actor: m.organiser,
      payload: { action: 'start' },
    });
    expect(none.statusCode).toBe(404);
  });

  test('saving the agenda keeps the times of items sent back with their id; new items have none', async () => {
    const m = await meeting();
    await stepped(m, 'start');
    const running = await stepped(m, 'next');
    const [apologies, accounts, aob] = running.items;
    const saved = await request(m.agenda, {
      method: 'PUT',
      actor: m.organiser,
      payload: {
        items: [
          { id: apologies!.id, title: 'Apologies' },
          { title: 'Late item' },
          { id: accounts!.id, title: 'Accounts, revised', minutes: 25 },
          { id: aob!.id, title: 'Any other business' },
        ],
      },
    });
    expect(saved.statusCode).toBe(200);
    const after = saved.json() as Agenda;
    expect(after.items.map((item) => [item.title, item.startedAt, item.endedAt])).toEqual([
      ['Apologies', apologies!.startedAt, apologies!.endedAt],
      ['Late item', null, null],
      ['Accounts, revised', accounts!.startedAt, null],
      ['Any other business', null, null],
    ]);
    expect(after.running).toEqual({ itemId: accounts!.id, startedAt: accounts!.startedAt! });
    // The next one not yet started comes next, wherever it sits.
    const next = await stepped(m, 'next');
    expect(next.running?.itemId).toBe(after.items[1]!.id);
  });

  test('the database holds one running item per meeting and ends after starts', async () => {
    const m = await meeting();
    const { ownerDb } = await getHarness();
    const now = new Date();
    const refused = async (
      times: { startedAt: Date | null; endedAt: Date | null },
      id?: string,
    ) => {
      try {
        await ownerDb
          .update(meetingAgendaItems)
          .set(times)
          .where(
            id ? eq(meetingAgendaItems.id, id) : eq(meetingAgendaItems.meetingId, m.meetingId),
          );
        return false;
      } catch {
        return true;
      }
    };
    // Two items running at once.
    expect(await refused({ startedAt: now, endedAt: null })).toBe(true);
    // Ended before it started, or without starting.
    const first = m.items[0]!.id;
    expect(await refused({ startedAt: now, endedAt: new Date(now.getTime() - 1000) }, first)).toBe(
      true,
    );
    expect(await refused({ startedAt: null, endedAt: now }, first)).toBe(true);
    expect(await refused({ startedAt: now, endedAt: now }, first)).toBe(false);
  });
});
