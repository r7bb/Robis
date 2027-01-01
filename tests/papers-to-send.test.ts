import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { meetingAttendees, meetings } from '@robis/database';
import { dayAfter, dayBefore, seatToday } from '@robis/shared';
import { and, eq } from 'drizzle-orm';
import {
  type Actor,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';
import { board, type Trust } from './resolutions-setup.ts';

/**
 * The organiser's papers nudge on Your day: each meeting in the week ahead
 * whose papers the caller may send and has not, that has a paper or an
 * agenda item still waiting for one, with how many papers they may open
 * and how many items wait and are late. Never for someone who may not
 * send them, an agent, or someone who left; never another workspace's
 * meetings; a closed session item is counted but never named, and a paper
 * the organiser may not open is not counted. Each says how many people
 * sending would tell now, as sending decides.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;

/** Words unusual enough that finding them in a response means they leaked. */
const SECRET = 'Quillfeather severance';

/** The UTC day `n` days from today (the meetings here keep the UTC zone). */
function dayFromToday(n: number): string {
  let day = seatToday();
  for (let i = 0; i < Math.abs(n); i += 1) day = n > 0 ? dayAfter(day) : dayBefore(day);
  return day;
}

type Row = {
  workspaceId: string;
  workspaceName: string;
  meetingId: string;
  meetingTitle: string;
  startsAt: string;
  papers: number;
  waiting: number;
  late: number;
  papersDueOn: string | null;
  recipients: number;
};

type Who = Actor | { authorization: string };
const as = (who: Who) => ('authorization' in who ? { headers: who } : { actor: who });

async function toSend(who: Who): Promise<Row[]> {
  const got = await request('/me/papers-to-send', as(who));
  expect(got.statusCode).toBe(200);
  return got.json().meetings as Row[];
}

/** A board meeting Ana organises, `daysAhead` days out, with Ben and Cy asked. */
async function meeting(s: Trust, daysAhead = 3, title = 'Board, January') {
  const startsAt = new Date(Date.now() + daysAhead * DAY_MS);
  const made = await request(`${s.ws}/meetings`, {
    method: 'POST',
    actor: s.ana,
    payload: { title, startsAt, attendeeIds: [s.ben.id, s.cy.id] },
  });
  expect(made.statusCode).toBe(201);
  const id = made.json().meeting.id as string;
  return { id, url: `${s.ws}/meetings/${id}`, startsAt };
}

async function document(s: Trust, title: string, extra: object = {}) {
  const made = await request(`${s.ws}/documents`, {
    method: 'POST',
    actor: s.owner,
    payload: { title, ...extra },
  });
  expect(made.statusCode).toBe(201);
  return made.json().document.id as string;
}

async function papers(url: string, who: Actor, documentIds: string[]) {
  const set = await request(`${url}/papers`, {
    method: 'PUT',
    actor: who,
    payload: { documentIds },
  });
  expect(set.statusCode).toBe(200);
}

async function agenda(url: string, who: Actor, body: object) {
  const set = await request(`${url}/agenda`, { method: 'PUT', actor: who, payload: body });
  expect(set.statusCode).toBe(200);
}

/** A meeting with two papers and nothing waiting: ready to send. */
async function readyMeeting(s: Trust, daysAhead = 3) {
  const m = await meeting(s, daysAhead);
  await papers(m.url, s.ana, [await document(s, 'Accounts'), await document(s, 'Plan')]);
  return m;
}

describe('the organiser’s papers to send', () => {
  test('lists a coming meeting whose papers are not sent, and drops it once they are', async () => {
    const s = await board();
    const m = await readyMeeting(s);
    expect(await toSend(s.ana)).toEqual([
      {
        workspaceId: s.workspaceId,
        workspaceName: 'Harbour Trust',
        meetingId: m.id,
        meetingTitle: 'Board, January',
        startsAt: m.startsAt.toISOString(),
        papers: 2,
        waiting: 0,
        late: 0,
        papersDueOn: null,
        recipients: 2,
      },
    ]);
    const sent = await request(`${m.url}/papers/send`, { method: 'POST', actor: s.ana });
    expect(sent.statusCode).toBe(200);
    expect(await toSend(s.ana)).toEqual([]);
  });

  test('an admin, who may send them too, sees it; a member who may not, a guest and an agent do not', async () => {
    const s = await board();
    const m = await readyMeeting(s);
    expect((await toSend(s.adm)).map((row) => row.meetingId)).toEqual([m.id]);
    expect((await toSend(s.owner)).map((row) => row.meetingId)).toEqual([m.id]);
    expect(await toSend(s.ben)).toEqual([]);
    expect(await toSend(s.guest)).toEqual([]);
    // An agent's token is answered as nobody, as for the papers due.
    expect((await request('/me/papers-to-send', as(s.agent))).statusCode).toBe(401);
  });

  test('not a meeting more than a week out, called off or started', async () => {
    const s = await board();
    const far = await readyMeeting(s, 8);
    const canceled = await readyMeeting(s);
    const started = await readyMeeting(s);
    const listed = await readyMeeting(s);
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetings)
      .set({ canceledAt: new Date() })
      .where(eq(meetings.id, canceled.id));
    const past = new Date(Date.now() - 60_000);
    await ownerDb
      .update(meetings)
      .set({ startsAt: past, lastStartsAt: past })
      .where(eq(meetings.id, started.id));
    const ids = (await toSend(s.ana)).map((row) => row.meetingId);
    expect(ids).toEqual([listed.id]);
    expect(ids).not.toContain(far.id);
  });

  test('not for someone removed from the workspace', async () => {
    const s = await board();
    await readyMeeting(s);
    const removed = await request(`${s.ws}/members/${s.ana.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
    expect(await toSend(s.ana)).toEqual([]);
  });

  test('never another workspace’s meetings', async () => {
    const s = await board();
    const mine = await readyMeeting(s);
    const other = await createActor('Other');
    const elsewhere = await createWorkspace(other, 'Elsewhere');
    const made = await request(`/workspaces/${elsewhere.id}/meetings`, {
      method: 'POST',
      actor: other,
      payload: { title: 'Their board', startsAt: new Date(Date.now() + 2 * DAY_MS) },
    });
    expect(made.statusCode).toBe(201);
    const theirs = made.json().meeting.id as string;
    const doc = await request(`/workspaces/${elsewhere.id}/documents`, {
      method: 'POST',
      actor: other,
      payload: { title: 'Their accounts' },
    });
    const set = await request(`/workspaces/${elsewhere.id}/meetings/${theirs}/papers`, {
      method: 'PUT',
      actor: other,
      payload: { documentIds: [doc.json().document.id] },
    });
    expect(set.statusCode).toBe(200);
    expect((await toSend(s.ana)).map((row) => row.meetingId)).toEqual([mine.id]);
    expect((await toSend(s.owner)).map((row) => row.meetingId)).toEqual([mine.id]);
    expect((await toSend(other)).map((row) => row.meetingId)).toEqual([theirs]);
  });

  test('counts the items waiting, late once the deadline has passed', async () => {
    const s = await board();
    const m = await meeting(s);
    const linked = await document(s, 'Treasurer report');
    const items = [
      { title: 'Chair’s report', presenterId: s.ben.id },
      { title: 'Accounts', presenterId: s.cy.id, documentId: linked },
      { title: 'Any other business' },
    ];
    await agenda(m.url, s.ana, { papersDueOn: dayFromToday(1), items });
    expect(await toSend(s.ana)).toMatchObject([
      { meetingId: m.id, papers: 0, waiting: 1, late: 0, papersDueOn: dayFromToday(1) },
    ]);
    const kept = await request(`${m.url}/agenda`, { actor: s.ana });
    const ids = (kept.json().items as { id: string }[]).map((item) => item.id);
    await agenda(m.url, s.ana, {
      papersDueOn: dayFromToday(-1),
      items: items.map((item, index) => ({ ...item, id: ids[index] })),
    });
    expect(await toSend(s.ana)).toMatchObject([
      { meetingId: m.id, papers: 0, waiting: 1, late: 1, papersDueOn: dayFromToday(-1) },
    ]);
  });

  test('a closed session item waiting is counted, its title never sent', async () => {
    const s = await board();
    const m = await meeting(s);
    await agenda(m.url, s.ana, {
      papersDueOn: dayFromToday(2),
      items: [
        { title: SECRET, presenterId: s.cy.id, closed: true },
        { title: 'Open item', presenterId: s.ben.id },
      ],
    });
    const got = await request('/me/papers-to-send', { actor: s.ana });
    expect(got.body).not.toContain('Quillfeather');
    expect(got.body).not.toContain('Open item');
    expect(got.json().meetings).toMatchObject([{ meetingId: m.id, waiting: 2, late: 0 }]);
  });

  test('a paper on a private board the organiser cannot open is not counted', async () => {
    const s = await board();
    const m = await readyMeeting(s);
    const hush = await request(`${s.ws}/projects`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Hush', key: 'HUSH', private: true },
    });
    expect(hush.statusCode).toBe(201);
    const secret = await document(s, SECRET, { projectId: hush.json().project.id });
    const shown = await request(`${m.url}/papers`, { actor: s.owner });
    const kept = (shown.json().papers as { documentId: string }[]).map((p) => p.documentId);
    await papers(m.url, s.owner, [...kept, secret]);
    const got = await request('/me/papers-to-send', { actor: s.ana });
    expect(got.body).not.toContain('Quillfeather');
    expect(got.json().meetings).toMatchObject([{ meetingId: m.id, papers: 2 }]);
    expect(await toSend(s.owner)).toMatchObject([{ meetingId: m.id, papers: 3 }]);
  });

  test('not a meeting with neither papers nor items waiting', async () => {
    const s = await board();
    const m = await meeting(s);
    await agenda(m.url, s.ana, {
      papersDueOn: dayFromToday(2),
      items: [
        { title: 'Welcome' },
        { title: 'Accounts', presenterId: s.ben.id, documentId: await document(s, 'Accounts') },
      ],
    });
    expect(await toSend(s.ana)).toEqual([]);
  });
});

describe('how many sending would tell', () => {
  async function decline(meetingId: string, who: Actor) {
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetingAttendees)
      .set({ response: 'no' })
      .where(and(eq(meetingAttendees.meetingId, meetingId), eq(meetingAttendees.userId, who.id)));
  }

  test('counts people asked who may open a paper, not the sender, nor one who declined, left or is an agent', async () => {
    const s = await board();
    const bot = await request(`${s.ws}/agents`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Papers bot', role: 'MEMBER' },
    });
    expect(bot.statusCode).toBe(201);
    const botId = bot.json().agent.id as string;
    const hush = await request(`${s.ws}/projects`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Hush', key: 'HUSH', private: true },
    });
    expect(hush.statusCode).toBe(201);
    const projectId = hush.json().project.id as string;
    // Eve is asked too, but is not on the private board its only paper is on.
    for (const one of [s.ana, s.ben, s.cy, s.dee, s.adm]) {
      const added = await request(`${s.ws}/projects/${projectId}/people`, {
        method: 'POST',
        actor: s.owner,
        payload: { userId: one.id },
      });
      expect(added.statusCode).toBeLessThan(300);
    }
    const made = await request(`${s.ws}/meetings`, {
      method: 'POST',
      actor: s.ana,
      payload: {
        title: 'Pay review',
        startsAt: new Date(Date.now() + 3 * DAY_MS),
        attendeeIds: [s.ben.id, s.cy.id, s.dee.id, s.eve.id, s.adm.id, botId],
      },
    });
    expect(made.statusCode).toBe(201);
    const id = made.json().meeting.id as string;
    const url = `${s.ws}/meetings/${id}`;
    const { ownerDb } = await getHarness();
    const asked = await ownerDb
      .select({ userId: meetingAttendees.userId })
      .from(meetingAttendees)
      .where(eq(meetingAttendees.meetingId, id));
    expect(asked.map((row) => row.userId)).toContain(botId);
    await papers(url, s.ana, [await document(s, 'Salaries', { projectId })]);
    // Ben, Cy, Dee and Adm: not Ana, who would send them, Eve or the agent.
    expect(await toSend(s.ana)).toMatchObject([{ meetingId: id, papers: 1, recipients: 4 }]);

    await decline(id, s.cy);
    const removed = await request(`${s.ws}/members/${s.dee.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
    expect(await toSend(s.ana)).toMatchObject([{ meetingId: id, recipients: 2 }]);
    // The owner sending them would tell Ana, who organises it, too.
    expect(await toSend(s.owner)).toMatchObject([{ meetingId: id, recipients: 3 }]);

    const sent = await request(`${url}/papers/send`, { method: 'POST', actor: s.ana });
    expect(sent.statusCode).toBe(200);
    expect(sent.json().told).toBe(2);
  });

  test('none while nobody else is asked, and sending is refused', async () => {
    const s = await board();
    const made = await request(`${s.ws}/meetings`, {
      method: 'POST',
      actor: s.ana,
      payload: { title: 'Board, January', startsAt: new Date(Date.now() + 3 * DAY_MS) },
    });
    expect(made.statusCode).toBe(201);
    const id = made.json().meeting.id as string;
    const url = `${s.ws}/meetings/${id}`;
    await papers(url, s.ana, [await document(s, 'Accounts')]);
    expect(await toSend(s.ana)).toMatchObject([{ meetingId: id, papers: 1, recipients: 0 }]);
    const sent = await request(`${url}/papers/send`, { method: 'POST', actor: s.ana });
    expect([sent.statusCode, sent.json().error]).toEqual([409, 'no_recipients']);
  });

  test('with no paper on it yet, counts who would hear once theirs is', async () => {
    const s = await board();
    const m = await meeting(s);
    await agenda(m.url, s.ana, {
      papersDueOn: dayFromToday(2),
      items: [{ title: 'Chair’s report', presenterId: s.ben.id }],
    });
    expect(await toSend(s.ana)).toMatchObject([
      { meetingId: m.id, papers: 0, waiting: 1, recipients: 2 },
    ]);
    await decline(m.id, s.ben);
    await decline(m.id, s.cy);
    expect(await toSend(s.ana)).toMatchObject([{ meetingId: m.id, waiting: 1, recipients: 0 }]);
  });
});
