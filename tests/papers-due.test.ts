import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import { auditEvents, meetings, notifications, WORKSPACE_EXPORT_JOB } from '@robis/database';
import { dayAfter, dayBefore, seatToday } from '@robis/shared';
import { localDiskStorage, readZip } from '@robis/storage';
import { runPapersDueScan } from '@robis/worker/papers-due';
import { and, eq } from 'drizzle-orm';
import {
  type Actor,
  closeHarness,
  getHarness,
  MEDIA_ROOT,
  request,
  resetDatabase,
} from './harness.ts';
import { board, type Trust } from './resolutions-setup.ts';

/**
 * A meeting's papers deadline: its organiser or an admin sets and clears
 * it with the agenda, on or before the meeting's day, never a member who
 * does not organise it nor an agent, and each change is on the trail. An
 * item with a presenter and no document is marked due, then late; Your day
 * lists only the presenter's own waiting items and drops one once a
 * document is linked; the day before, the worker tells each waiting
 * presenter once. A closed session item's title reaches nobody who may
 * not read it. The workspace export carries the deadline.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;

/** The UTC day `n` days from today (the meetings here keep the UTC zone). */
function dayFromToday(n: number): string {
  let day = seatToday();
  for (let i = 0; i < Math.abs(n); i += 1) day = n > 0 ? dayAfter(day) : dayBefore(day);
  return day;
}

type Item = {
  id: string;
  title: string | null;
  presenter: { id: string } | null;
  closed: boolean;
  paperDue: { dueOn: string; late: boolean } | null;
};
type Agenda = { items: Item[]; papersDueOn: string | null; papersDueLatestOn: string };
type Who = Actor | { authorization: string };
const as = (who: Who) => ('authorization' in who ? { headers: who } : { actor: who });

/** Words unusual enough that finding them in a response means they leaked. */
const SECRET = 'Quillfeather severance';

/** A board meeting the owner organises, ten days ahead. */
async function meeting(s: Trust, daysAhead = 10) {
  const made = await request(`${s.ws}/meetings`, {
    method: 'POST',
    actor: s.owner,
    payload: { title: 'Board meeting', startsAt: new Date(Date.now() + daysAhead * DAY_MS) },
  });
  expect(made.statusCode).toBe(201);
  const id = made.json().meeting.id as string;
  return { id, url: `${s.ws}/meetings/${id}` };
}

const put = (url: string, who: Who, body: object) =>
  request(`${url}/agenda`, { method: 'PUT', ...as(who), payload: body });

async function agendaAs(url: string, who: Who): Promise<Agenda> {
  const got = await request(`${url}/agenda`, as(who));
  expect(got.statusCode).toBe(200);
  return got.json() as Agenda;
}

async function document(s: Trust, title: string) {
  const made = await request(`${s.ws}/documents`, {
    method: 'POST',
    actor: s.owner,
    payload: { title },
  });
  expect(made.statusCode).toBe(201);
  return made.json().document.id as string;
}

/**
 * An agenda of four: Ana's report waiting, Ben's with its paper linked,
 * one nobody presents, and a closed item Cy presents.
 */
async function agenda(s: Trust, url: string, papersDueOn: string | null) {
  const paper = await document(s, 'Treasurer report');
  const set = await put(url, s.owner, {
    papersDueOn,
    items: [
      { title: 'Chair’s report', presenterId: s.ana.id },
      { title: 'Accounts', presenterId: s.ben.id, documentId: paper },
      { title: 'Any other business' },
      { title: SECRET, presenterId: s.cy.id, closed: true },
    ],
  });
  expect(set.statusCode).toBe(200);
  return (set.json() as Agenda).items;
}

async function mine(who: Who) {
  const got = await request('/me/papers-due', as(who));
  expect(got.statusCode).toBe(200);
  return got.json().items as {
    meetingId: string;
    meetingTitle: string;
    itemId: string;
    itemTitle: string;
    dueOn: string;
    late: boolean;
    workspaceId: string;
    workspaceName: string;
  }[];
}

async function trail(s: Trust) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ payload: auditEvents.payload })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.workspaceId, s.workspaceId),
        eq(auditEvents.eventType, 'meeting.papers_due_set'),
      ),
    );
  return rows.map((row) => JSON.parse(row.payload) as { title: string; on: string | null });
}

describe('setting the papers deadline', () => {
  test('the organiser sets it and clears it, and each change is on the trail once', async () => {
    const s = await board();
    const m = await meeting(s);
    const due = dayFromToday(3);
    const set = await put(m.url, s.owner, { papersDueOn: due, items: [] });
    expect(set.statusCode).toBe(200);
    expect(set.json()).toMatchObject({ papersDueOn: due, papersDueLatestOn: dayFromToday(10) });
    // The same day again, or leaving it out, changes nothing.
    expect((await put(m.url, s.owner, { papersDueOn: due, items: [] })).statusCode).toBe(200);
    expect((await put(m.url, s.owner, { items: [] })).statusCode).toBe(200);
    expect((await agendaAs(m.url, s.eve)).papersDueOn).toBe(due);
    const cleared = await put(m.url, s.owner, { papersDueOn: null, items: [] });
    expect(cleared.json().papersDueOn).toBeNull();
    expect(await trail(s)).toEqual([
      { title: 'Board meeting', on: due },
      { title: 'Board meeting', on: null },
    ]);
  });

  test('an admin sets it too; the meeting’s own day is the latest', async () => {
    const s = await board();
    const m = await meeting(s);
    const set = await put(m.url, s.adm, { papersDueOn: dayFromToday(10), items: [] });
    expect(set.statusCode).toBe(200);
  });

  test('a member who does not organise it, a guest and an agent may not', async () => {
    const s = await board();
    const m = await meeting(s);
    for (const who of [s.ana, s.guest, s.agent] as Who[]) {
      const tried = await put(m.url, who, { papersDueOn: dayFromToday(3), items: [] });
      expect(tried.statusCode).toBe(403);
    }
    expect((await agendaAs(m.url, s.ana)).papersDueOn).toBeNull();
    expect(await trail(s)).toEqual([]);
  });

  test('a day after the meeting’s is refused, and nothing of the agenda is saved', async () => {
    const s = await board();
    const m = await meeting(s);
    const tried = await put(m.url, s.owner, {
      papersDueOn: dayFromToday(11),
      items: [{ title: 'Welcome' }],
    });
    expect(tried.statusCode).toBe(400);
    expect(tried.json().error).toBe('papers_due_after_meeting');
    const now = await agendaAs(m.url, s.owner);
    expect(now).toMatchObject({ papersDueOn: null, items: [] });
  });
});

describe('the agenda’s marks', () => {
  test('an item waiting for its paper is due, then late; others show nothing', async () => {
    const s = await board();
    const m = await meeting(s);
    const due = dayFromToday(3);
    const items = await agenda(s, m.url, due);
    expect(items.map((item) => item.paperDue)).toEqual([
      { dueOn: due, late: false },
      null,
      null,
      { dueOn: due, late: false },
    ]);

    const past = dayFromToday(-1);
    const late = await put(m.url, s.owner, {
      papersDueOn: past,
      items: items.map((item) => ({
        id: item.id,
        title: item.title,
        presenterId: item.presenter?.id ?? null,
        closed: item.closed,
      })),
    });
    expect(late.statusCode).toBe(200);
    expect((late.json() as Agenda).items[0]!.paperDue).toEqual({ dueOn: past, late: true });
  });

  test('a guest and an agent see no mark, nor the title, on a closed item', async () => {
    const s = await board();
    const m = await meeting(s);
    await agenda(s, m.url, dayFromToday(3));
    for (const who of [s.guest, s.agent] as Who[]) {
      const got = await request(`${m.url}/agenda`, as(who));
      expect(got.body).not.toContain('Quillfeather');
      const { items } = got.json() as Agenda;
      expect(items[3]).toMatchObject({ title: null, paperDue: null });
      expect(items[0]!.paperDue).not.toBeNull();
    }
  });

  test('a cancelled or started meeting marks nothing', async () => {
    const s = await board();
    const m = await meeting(s);
    await agenda(s, m.url, dayFromToday(3));
    const { ownerDb } = await getHarness();
    await ownerDb.update(meetings).set({ canceledAt: new Date() }).where(eq(meetings.id, m.id));
    expect((await agendaAs(m.url, s.ana)).items.map((item) => item.paperDue)).toEqual([
      null,
      null,
      null,
      null,
    ]);
    const started = new Date(Date.now() - 60_000);
    await ownerDb
      .update(meetings)
      .set({ canceledAt: null, startsAt: started, lastStartsAt: started })
      .where(eq(meetings.id, m.id));
    expect((await agendaAs(m.url, s.ana)).items.every((item) => item.paperDue === null)).toBe(true);
  });
});

describe('Your day', () => {
  test('lists only the presenter’s own waiting items, and drops one once its paper is linked', async () => {
    const s = await board();
    const m = await meeting(s);
    const due = dayFromToday(3);
    const items = await agenda(s, m.url, due);

    expect(await mine(s.ana)).toEqual([
      {
        workspaceId: s.workspaceId,
        workspaceName: 'Harbour Trust',
        meetingId: m.id,
        meetingTitle: 'Board meeting',
        itemId: items[0]!.id,
        itemTitle: 'Chair’s report',
        dueOn: due,
        late: false,
      },
    ]);
    // Ben linked his; the owner presents nothing; Cy, a member, reads his closed item.
    expect(await mine(s.ben)).toEqual([]);
    expect(await mine(s.owner)).toEqual([]);
    expect((await mine(s.cy)).map((one) => one.itemTitle)).toEqual([SECRET]);
    // An agent's token is answered as nobody, as for the papers to read.
    expect((await request('/me/papers-due', as(s.agent))).statusCode).toBe(401);

    const paper = await document(s, 'Chair report');
    const linked = await put(m.url, s.owner, {
      items: items.map((item, index) => ({
        id: item.id,
        title: item.title,
        presenterId: item.presenter?.id ?? null,
        closed: item.closed,
        ...(index === 0 ? { documentId: paper } : {}),
      })),
    });
    expect(linked.statusCode).toBe(200);
    expect(await mine(s.ana)).toEqual([]);
  });

  test('from a week before the deadline, not earlier', async () => {
    const s = await board();
    const m = await meeting(s, 20);
    await agenda(s, m.url, dayFromToday(8));
    expect(await mine(s.ana)).toEqual([]);
    await agenda(s, m.url, dayFromToday(7));
    expect((await mine(s.ana)).map((one) => one.itemTitle)).toEqual(['Chair’s report']);
  });

  test('a late paper still shows, marked late', async () => {
    const s = await board();
    const m = await meeting(s);
    await agenda(s, m.url, dayFromToday(-2));
    expect((await mine(s.ana)).map((one) => one.late)).toEqual([true]);
  });

  test('a guest presenting a closed item never finds it, title and all', async () => {
    const s = await board();
    const m = await meeting(s);
    const set = await put(m.url, s.owner, {
      papersDueOn: dayFromToday(3),
      items: [
        { title: SECRET, presenterId: s.guest.id, closed: true },
        { title: 'Open item', presenterId: s.guest.id },
      ],
    });
    expect(set.statusCode).toBe(200);
    const got = await request('/me/papers-due', { actor: s.guest });
    expect(got.body).not.toContain('Quillfeather');
    expect((got.json().items as { itemTitle: string }[]).map((one) => one.itemTitle)).toEqual([
      'Open item',
    ]);
  });
});

/** The reminders someone was given, as the notification rows hold them. */
async function reminders(userId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({
      id: notifications.id,
      workspaceId: notifications.workspaceId,
      actorId: notifications.actorId,
      payload: notifications.payload,
    })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.kind, 'meeting')));
  return rows
    .map((row) => ({ ...row, payload: JSON.parse(row.payload) as Record<string, string> }))
    .filter((row) => row.payload.change === 'paper_due');
}

async function remindedOf(people: Actor[]) {
  const counts: Record<string, number> = {};
  for (const person of people) counts[person.name] = (await reminders(person.id)).length;
  return counts;
}

/** Midday UTC on the day before a deadline three days from now. */
const dayBeforeDeadline = () => new Date(`${dayFromToday(2)}T12:00:00Z`);

const scan = async (now: Date = dayBeforeDeadline()) =>
  runPapersDueScan((await getHarness()).workerDb, now);

describe('the reminder the day before', () => {
  test('tells each waiting presenter once, by Robis, with the meeting and the item', async () => {
    const s = await board();
    const m = await meeting(s);
    const items = await agenda(s, m.url, dayFromToday(3));
    await scan();
    expect(await remindedOf([s.owner, s.ana, s.ben, s.cy, s.dee])).toEqual({
      Owner: 0,
      Ana: 1,
      Ben: 0,
      Cy: 1,
      Dee: 0,
    });
    const [told] = await reminders(s.ana.id);
    expect(told).toMatchObject({
      workspaceId: s.workspaceId,
      actorId: null,
      payload: {
        meetingId: m.id,
        itemId: items[0]!.id,
        title: 'Board meeting',
        body: 'Chair’s report',
        dueOn: dayFromToday(3),
        change: 'paper_due',
      },
    });
    const inbox = await request('/notifications', { actor: s.ana });
    expect(inbox.statusCode).toBe(200);
    const listed = (inbox.json().notifications as { payload: { change?: string } }[]).filter(
      (one) => one.payload.change === 'paper_due',
    );
    expect(listed).toHaveLength(1);
  });

  test('never twice, however often it runs', async () => {
    const s = await board();
    const m = await meeting(s);
    await agenda(s, m.url, dayFromToday(3));
    await scan();
    await scan(new Date(dayBeforeDeadline().getTime() + 15 * 60_000));
    await scan();
    expect(await remindedOf([s.ana, s.cy])).toEqual({ Ana: 1, Cy: 1 });
  });

  test('not on any other day', async () => {
    const s = await board();
    const m = await meeting(s);
    await agenda(s, m.url, dayFromToday(3));
    await scan(new Date(`${dayFromToday(1)}T12:00:00Z`));
    await scan(new Date(`${dayFromToday(3)}T12:00:00Z`));
    expect(await remindedOf([s.ana, s.cy])).toEqual({ Ana: 0, Cy: 0 });
  });

  test('not someone who has left the workspace', async () => {
    const s = await board();
    const m = await meeting(s);
    await agenda(s, m.url, dayFromToday(3));
    const removed = await request(`${s.ws}/members/${s.ana.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
    await scan();
    expect(await remindedOf([s.ana, s.cy])).toEqual({ Ana: 0, Cy: 1 });
  });

  test('not for a cancelled meeting', async () => {
    const s = await board();
    const m = await meeting(s);
    await agenda(s, m.url, dayFromToday(3));
    const { ownerDb } = await getHarness();
    await ownerDb.update(meetings).set({ canceledAt: new Date() }).where(eq(meetings.id, m.id));
    await scan();
    expect(await remindedOf([s.ana, s.cy])).toEqual({ Ana: 0, Cy: 0 });
  });

  test('not someone who turned meeting notices off', async () => {
    const s = await board();
    const m = await meeting(s);
    await agenda(s, m.url, dayFromToday(3));
    for (const channel of ['in_app', 'email', 'push']) {
      const off = await request('/me/notification-settings', {
        method: 'PUT',
        actor: s.ana,
        payload: { kind: 'meeting', channel, enabled: false },
      });
      expect(off.statusCode).toBe(200);
    }
    await scan();
    expect(await remindedOf([s.ana, s.cy])).toEqual({ Ana: 0, Cy: 1 });
  });

  test('a member presenting a closed item is told without its title', async () => {
    const s = await board();
    const m = await meeting(s);
    const set = await put(m.url, s.owner, {
      papersDueOn: dayFromToday(3),
      items: [{ title: SECRET, presenterId: s.ana.id, closed: true }],
    });
    expect(set.statusCode).toBe(200);
    await scan();
    const [told] = await reminders(s.ana.id);
    expect(told?.payload).toMatchObject({ meetingId: m.id, change: 'paper_due' });
    expect(told?.payload).not.toHaveProperty('body');
    const inbox = await request('/notifications', { actor: s.ana });
    expect(inbox.body).not.toContain('Quillfeather');
  });

  test('not a guest presenting a closed item, whose title stays with members', async () => {
    const s = await board();
    const m = await meeting(s);
    const set = await put(m.url, s.owner, {
      papersDueOn: dayFromToday(3),
      items: [{ title: SECRET, presenterId: s.guest.id, closed: true }],
    });
    expect(set.statusCode).toBe(200);
    await scan();
    expect(await remindedOf([s.guest])).toEqual({ Guest: 0 });
    const inbox = await request('/notifications', { actor: s.guest });
    expect(inbox.body).not.toContain('Quillfeather');
  });
});

describe('the workspace export', () => {
  test('carries each meeting’s papers deadline', async () => {
    const s = await board();
    const m = await meeting(s);
    await put(m.url, s.owner, { papersDueOn: dayFromToday(3), items: [] });
    const base = `${s.ws}/exports`;
    const asked = await request(base, { method: 'POST', actor: s.owner });
    expect(asked.statusCode).toBe(202);
    const { db } = await getHarness();
    await runApiJobs(
      db,
      'test-runner',
      { error() {} },
      {
        [WORKSPACE_EXPORT_JOB]: (payload) =>
          runExportJob(db, localDiskStorage(MEDIA_ROOT), payload),
      },
    );
    const exportId = asked.json().export.id as string;
    const link = await request(`${base}/${exportId}/link`, { method: 'POST', actor: s.owner });
    const got = await request((link.json().url as string).replace(/^\/api/, ''), {
      actor: s.owner,
    });
    expect(got.statusCode).toBe(200);
    const entries = readZip(new Uint8Array(got.rawPayload), 10_000_000);
    const text = new Map(entries.map((e) => [e.name, new TextDecoder().decode(e.data)]));
    const rows = (text.get('meetings.jsonl') ?? '')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { id: string; papersDueOn: string | null });
    expect(rows.find((row) => row.id === m.id)?.papersDueOn).toBe(dayFromToday(3));
    expect(text.get('README.txt') ?? '').toContain('Its papersDueOn is the day its papers are due');
  });
});
