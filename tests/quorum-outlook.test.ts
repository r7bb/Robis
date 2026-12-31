import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { meetings } from '@robis/database';
import { eq } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  getHarness,
  recordQueries,
  request,
  resetDatabase,
} from './harness.ts';
import { call, type Trust, trust } from './proxies-fixture.ts';

/**
 * Quorum at risk before a meeting (organization mode): the meetings list
 * carries, for each meeting still to start, how many of the voting seats
 * held on its day said yes beside the quorum needed; the organiser and
 * owners and admins see it on Your day the day before and on the day.
 * The board: President Ana, Treasurer Ben and Secretary Cy vote, so a
 * majority is two; Archivist Dee holds a seat that does not vote.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type Outlook = {
  seats: number;
  yes: number;
  no: number;
  maybe: number;
  unanswered: number;
  vacant: number;
  needed: number;
  atRisk: boolean;
};
type Listed = { id: string; title: string; quorumOutlook: Outlook | null };
type Risk = {
  meetingId: string;
  workspaceId: string;
  workspaceName: string;
  title: string;
  startsAt: string;
  outlook: Outlook;
};

/** The board, with an admin, and the fixture's own meeting called off to keep the lists clear. */
async function board(name?: string) {
  const s = await trust(name);
  const admin = await createActor('Ada Admin');
  await addMember(s.owner, s.workspace.id, admin, 'ADMIN');
  expect((await call(s.mtg, s.chair, 'DELETE')).statusCode).toBe(204);
  return { ...s, admin };
}

/** A meeting the organiser calls at `startsAt`, asking these people. */
async function meetingAt(s: Trust, startsAt: Date, people: Actor[], title = 'Board, January') {
  const made = await call(`${s.ws}/meetings`, s.chair, 'POST', {
    title,
    startsAt: startsAt.toISOString(),
    timeZone: 'UTC',
    attendeeIds: people.map((one) => one.id),
  });
  expect(made.statusCode).toBe(201);
  return made.json().meeting.id as string;
}

async function answer(s: Trust, meetingId: string, who: Actor, response: 'yes' | 'no' | 'maybe') {
  const res = await call(`${s.ws}/meetings/${meetingId}/response`, who, 'POST', { response });
  expect(res.statusCode).toBe(200);
}

async function listed(s: Trust, who: Actor | Record<string, string>, scope = 'upcoming') {
  const url = `${s.ws}/meetings?scope=${scope}`;
  const res =
    'id' in who
      ? await request(url, { actor: who as Actor })
      : await request(url, { headers: who });
  expect(res.statusCode).toBe(200);
  return res.json().meetings as Listed[];
}

async function outlookOf(s: Trust, meetingId: string, who: Actor = s.owner) {
  const found = (await listed(s, who)).find((one) => one.id === meetingId);
  expect(found).toBeDefined();
  return found!.quorumOutlook;
}

async function risks(who: Actor): Promise<Risk[]> {
  const res = await request('/me/quorum-risks', { actor: who });
  expect(res.statusCode).toBe(200);
  return res.json().meetings as Risk[];
}

/** Midnight UTC `days` from today, plus `hours`. */
function dayAhead(days: number, hours: number): Date {
  const today = new Date(new Date().toISOString().slice(0, 10));
  return new Date(today.getTime() + days * DAY + hours * HOUR);
}

describe('the meetings list', () => {
  test('one yes of three seats needing two is at risk; a second yes is not', async () => {
    const s = await board();
    const id = await meetingAt(s, new Date(Date.now() + 2 * DAY), [s.ana, s.ben, s.cy]);
    await answer(s, id, s.ana, 'yes');
    expect(await outlookOf(s, id)).toEqual({
      seats: 3,
      yes: 1,
      no: 0,
      maybe: 0,
      unanswered: 2,
      vacant: 0,
      needed: 2,
      atRisk: true,
    });
    await answer(s, id, s.ben, 'yes');
    expect(await outlookOf(s, id)).toMatchObject({ yes: 2, unanswered: 1, atRisk: false });
  });

  test('a no and a maybe are never a yes; a holder not asked has not answered', async () => {
    const s = await board();
    const id = await meetingAt(s, new Date(Date.now() + 2 * DAY), [s.ana, s.ben]);
    await answer(s, id, s.ana, 'no');
    await answer(s, id, s.ben, 'maybe');
    expect(await outlookOf(s, id)).toMatchObject({
      seats: 3,
      yes: 0,
      no: 1,
      maybe: 1,
      unanswered: 1,
      atRisk: true,
    });
  });

  test('a vacant voting seat is counted apart and does not raise the quorum needed', async () => {
    const s = await board();
    const vacant = await call(`${s.ws}/seats`, s.owner, 'POST', {
      name: 'Vice chair',
      voting: true,
    });
    expect(vacant.statusCode).toBe(201);
    const id = await meetingAt(s, new Date(Date.now() + 2 * DAY), [s.ana, s.ben, s.cy]);
    await answer(s, id, s.ana, 'yes');
    await answer(s, id, s.ben, 'yes');
    expect(await outlookOf(s, id)).toMatchObject({
      seats: 3,
      yes: 2,
      vacant: 1,
      needed: 2,
      atRisk: false,
    });
  });

  test('one person holding two voting seats counts per seat, as quorum does', async () => {
    const s = await board();
    const vice = await call(`${s.ws}/seats`, s.owner, 'POST', { name: 'Vice chair', voting: true });
    const viceId = vice.json().seat.id as string;
    expect(
      (await call(`${s.ws}/seats/${viceId}/terms`, s.owner, 'POST', { userId: s.ana.id }))
        .statusCode,
    ).toBe(201);
    const id = await meetingAt(s, new Date(Date.now() + 2 * DAY), [s.ana, s.ben, s.cy]);
    await answer(s, id, s.ana, 'yes');
    // Four seats need three; Ana's yes is two of them.
    expect(await outlookOf(s, id)).toMatchObject({ seats: 4, yes: 2, needed: 3, atRisk: true });
    await answer(s, id, s.cy, 'yes');
    expect(await outlookOf(s, id)).toMatchObject({ yes: 3, atRisk: false });
  });

  test('outside organization mode there is none', async () => {
    const s = await board();
    const id = await meetingAt(s, new Date(Date.now() + 2 * DAY), [s.ana]);
    const off = await call(`${s.ws}/organization`, s.owner, 'PUT', { on: false });
    expect(off.statusCode).toBe(200);
    expect(await outlookOf(s, id)).toBe(null);
  });

  test('a past, a started and a called-off meeting have none', async () => {
    const s = await board();
    const { db } = await getHarness();
    const past = await meetingAt(s, new Date(Date.now() + DAY), [s.ana], 'Past');
    const started = await meetingAt(s, new Date(Date.now() + DAY), [s.ana], 'Started');
    const off = await meetingAt(s, new Date(Date.now() + DAY), [s.ana], 'Called off');
    const ago = (ms: number) => new Date(Date.now() - ms);
    await db
      .update(meetings)
      .set({ startsAt: ago(DAY), lastStartsAt: ago(DAY) })
      .where(eq(meetings.id, past));
    await db
      .update(meetings)
      .set({ startsAt: ago(10 * 60_000), lastStartsAt: ago(10 * 60_000) })
      .where(eq(meetings.id, started));
    expect((await call(`${s.ws}/meetings/${off}`, s.chair, 'DELETE')).statusCode).toBe(204);

    expect(await outlookOf(s, started)).toBe(null);
    const before = await listed(s, s.owner, 'past');
    expect(before.find((one) => one.id === past)?.quorumOutlook).toBe(null);
    expect(before.find((one) => one.id === off)?.quorumOutlook).toBe(null);
  });

  test('a guest and an agent read it, as they read the seats', async () => {
    const s = await board();
    const id = await meetingAt(s, new Date(Date.now() + 2 * DAY), [s.ana]);
    await answer(s, id, s.ana, 'yes');
    const seen = await outlookOf(s, id);
    expect(seen).toMatchObject({ yes: 1, atRisk: true });
    expect((await call(`${s.ws}/seats`, s.guest, 'GET')).statusCode).toBe(200);
    expect(await outlookOf(s, id, s.guest)).toEqual(seen);
    const byAgent = (await listed(s, s.agent)).find((one) => one.id === id);
    expect(byAgent?.quorumOutlook).toEqual(seen);
  });

  test('another workspace’s seats and answers are its own', async () => {
    const s = await board();
    const other = await board('Lakeside Club');
    // Lakeside has a fourth voting seat; the Harbour Trust still has three.
    const extra = await call(`${other.ws}/seats`, other.owner, 'POST', {
      name: 'Vice chair',
      voting: true,
    });
    expect(extra.statusCode).toBe(201);
    const here = await meetingAt(s, new Date(Date.now() + 2 * DAY), [s.ana]);
    const there = await meetingAt(other, new Date(Date.now() + 2 * DAY), [other.ana, other.ben]);
    await answer(other, there, other.ana, 'yes');
    await answer(other, there, other.ben, 'yes');
    expect(await outlookOf(s, here)).toMatchObject({ seats: 3, yes: 0, vacant: 0, atRisk: true });
    expect(await outlookOf(other, there, other.owner)).toMatchObject({
      seats: 3,
      yes: 2,
      vacant: 1,
      atRisk: false,
    });
  });

  test('reads a few queries however many meetings, on however many days', async () => {
    const s = await board();
    const count = async () => {
      const done = recordQueries();
      await listed(s, s.owner);
      return done().length;
    };
    await meetingAt(s, new Date(Date.now() + 2 * DAY), [s.ana, s.ben]);
    await meetingAt(s, new Date(Date.now() + 3 * DAY), [s.cy]);
    await count();
    const few = await count();
    for (const days of [4, 5, 6, 7, 8, 9]) {
      await meetingAt(s, new Date(Date.now() + days * DAY), [s.ana, s.ben, s.cy]);
    }
    expect(await count()).toBe(few);
  });
});

describe('Your day', () => {
  test('the organiser, an owner and an admin see a meeting tomorrow at risk; a plain member does not', async () => {
    const s = await board();
    const id = await meetingAt(s, dayAhead(1, 18), [s.ana, s.ben, s.cy]);
    await answer(s, id, s.ana, 'yes');
    for (const who of [s.chair, s.owner, s.admin]) {
      expect(await risks(who)).toEqual([
        {
          meetingId: id,
          workspaceId: s.workspace.id,
          workspaceName: 'Harbour Trust',
          title: 'Board, January',
          startsAt: dayAhead(1, 18).toISOString(),
          outlook: expect.objectContaining({ seats: 3, yes: 1, needed: 2, atRisk: true }),
        },
      ]);
    }
    for (const who of [s.dee, s.ana, s.guest]) expect(await risks(who)).toEqual([]);
    // A workspace token reads no list across workspaces.
    const byAgent = await request('/me/quorum-risks', { headers: s.agent });
    expect(byAgent.statusCode).toBe(401);
    expect(byAgent.json().meetings).toBeUndefined();
  });

  test('a meeting later today is listed; one in two or more days is not yet', async () => {
    const s = await board();
    const soon = await meetingAt(s, new Date(Date.now() + 5 * 60_000), [s.ana], 'Soon');
    await meetingAt(s, dayAhead(2, 1), [s.ana], 'Later');
    await meetingAt(s, dayAhead(5, 12), [s.ana], 'Next week');
    expect((await risks(s.owner)).map((one) => one.meetingId)).toEqual([soon]);
  });

  test('goes once quorum is expected, and comes back when a yes turns to no', async () => {
    const s = await board();
    const id = await meetingAt(s, dayAhead(1, 12), [s.ana, s.ben, s.cy]);
    await answer(s, id, s.ana, 'yes');
    expect(await risks(s.chair)).toHaveLength(1);
    await answer(s, id, s.ben, 'yes');
    expect(await risks(s.chair)).toEqual([]);
    await answer(s, id, s.ben, 'no');
    expect(await risks(s.chair)).toHaveLength(1);
  });

  test('another workspace’s owner sees only their own', async () => {
    const s = await board();
    const other = await board('Lakeside Club');
    const here = await meetingAt(s, dayAhead(1, 12), [s.ana]);
    expect((await risks(s.owner)).map((one) => one.meetingId)).toEqual([here]);
    expect(await risks(other.owner)).toEqual([]);
  });

  test('nothing outside organization mode or for a called-off meeting', async () => {
    const s = await board();
    const id = await meetingAt(s, dayAhead(1, 12), [s.ana]);
    expect(await risks(s.owner)).toHaveLength(1);
    expect((await call(`${s.ws}/meetings/${id}`, s.chair, 'DELETE')).statusCode).toBe(204);
    expect(await risks(s.owner)).toEqual([]);
    await meetingAt(s, dayAhead(1, 13), [s.ana]);
    expect(await risks(s.owner)).toHaveLength(1);
    expect((await call(`${s.ws}/organization`, s.owner, 'PUT', { on: false })).statusCode).toBe(
      200,
    );
    expect(await risks(s.owner)).toEqual([]);
  });
});
