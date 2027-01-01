import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { meetings } from '@robis/database';
import { eq } from 'drizzle-orm';
import { writeText } from './document-confirmations-fixture.ts';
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
import { board, type Trust } from './resolutions-setup.ts';

/**
 * The organiser's changed papers nudge on Your day: each meeting in the
 * week ahead whose papers the caller may send and were sent, with how many
 * papers they may open changed since. Gone once they are told or the
 * papers are sent again; never for someone who may not send them, an
 * agent, or someone who left; never another workspace's meetings; a paper
 * the organiser may not open is not counted, and no paper is named.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;

/** Words unusual enough that finding them in a response means they leaked. */
const SECRET = 'Quillfeather severance';

type Row = {
  workspaceId: string;
  workspaceName: string;
  meetingId: string;
  meetingTitle: string;
  startsAt: string;
  changed: number;
};

type Who = Actor | { authorization: string };
const as = (who: Who) => ('authorization' in who ? { headers: who } : { actor: who });

async function changed(who: Who): Promise<Row[]> {
  const got = await request('/me/papers-changed', as(who));
  expect(got.statusCode).toBe(200);
  return got.json().meetings as Row[];
}

const ids = async (who: Who) => (await changed(who)).map((row) => row.meetingId);

async function document(s: Trust, title: string, extra: object = {}) {
  const made = await request(`${s.ws}/documents`, {
    method: 'POST',
    actor: s.owner,
    payload: { title, ...extra },
  });
  expect(made.statusCode).toBe(201);
  const id = made.json().document.id as string;
  await writeText(id, `${title}, as first written.`);
  return id;
}

async function setPapers(url: string, who: Actor, documentIds: string[]) {
  const set = await request(`${url}/papers`, {
    method: 'PUT',
    actor: who,
    payload: { documentIds },
  });
  expect(set.statusCode).toBe(200);
}

async function send(url: string, who: Actor) {
  const sent = await request(`${url}/papers/send`, { method: 'POST', actor: who });
  expect(sent.statusCode).toBe(200);
}

/**
 * A board meeting Ana organises, `daysAhead` days out, with Ben and Cy
 * asked and two papers, Accounts and Plan; sent unless asked not to.
 */
async function meeting(s: Trust, { daysAhead = 3, sent = true } = {}) {
  const startsAt = new Date(Date.now() + daysAhead * DAY_MS);
  const made = await request(`${s.ws}/meetings`, {
    method: 'POST',
    actor: s.ana,
    payload: { title: 'Board, January', startsAt, attendeeIds: [s.ben.id, s.cy.id] },
  });
  expect(made.statusCode).toBe(201);
  const id = made.json().meeting.id as string;
  const url = `${s.ws}/meetings/${id}`;
  const accounts = await document(s, 'Accounts');
  const plan = await document(s, 'Plan');
  await setPapers(url, s.ana, [accounts, plan]);
  if (sent) await send(url, s.ana);
  return { id, url, startsAt, accounts, plan };
}

/** A meeting sent, then one of its papers rewritten. */
async function changedMeeting(s: Trust, daysAhead = 3) {
  const m = await meeting(s, { daysAhead });
  await writeText(m.accounts, 'Accounts, rewritten.');
  return m;
}

const tell = (url: string, who: Actor, documentId: string) =>
  request(`${url}/papers/${documentId}/tell-changed`, { method: 'POST', actor: who });

describe('the organiser’s changed papers', () => {
  test('lists a sent meeting once a paper’s words change, with how many, until people are told', async () => {
    const s = await board();
    const m = await meeting(s);
    expect(await changed(s.ana)).toEqual([]);

    await writeText(m.accounts, 'Accounts, rewritten.');
    await writeText(m.plan, 'Plan, rewritten.');
    expect(await changed(s.ana)).toEqual([
      {
        workspaceId: s.workspaceId,
        workspaceName: 'Harbour Trust',
        meetingId: m.id,
        meetingTitle: 'Board, January',
        startsAt: m.startsAt.toISOString(),
        changed: 2,
      },
    ]);

    expect((await tell(m.url, s.ana, m.accounts)).statusCode).toBe(200);
    expect(await changed(s.ana)).toMatchObject([{ meetingId: m.id, changed: 1 }]);
    expect((await tell(m.url, s.ana, m.plan)).statusCode).toBe(200);
    expect(await changed(s.ana)).toEqual([]);
  });

  test('gone once the papers are sent again', async () => {
    const s = await board();
    const m = await changedMeeting(s);
    expect(await ids(s.ana)).toEqual([m.id]);
    // Sending again waits a day from the last time.
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(meetings)
      .set({ papersSentAt: new Date(Date.now() - 2 * DAY_MS) })
      .where(eq(meetings.id, m.id));
    await send(m.url, s.ana);
    expect(await changed(s.ana)).toEqual([]);
  });

  test('an admin, who may send them too, sees it; a member who may not, a guest and an agent do not', async () => {
    const s = await board();
    const m = await changedMeeting(s);
    expect(await ids(s.adm)).toEqual([m.id]);
    expect(await ids(s.owner)).toEqual([m.id]);
    expect(await changed(s.ben)).toEqual([]);
    expect(await changed(s.guest)).toEqual([]);
    // An agent's token is answered as nobody, as for the papers to send.
    expect((await request('/me/papers-changed', as(s.agent))).statusCode).toBe(401);
  });

  test('not a meeting whose papers were never sent, nor for a paper added after sending', async () => {
    const s = await board();
    const unsent = await meeting(s, { sent: false });
    await writeText(unsent.accounts, 'Accounts, rewritten.');
    const sent = await meeting(s);
    const late = await document(s, 'Late report');
    await setPapers(sent.url, s.ana, [sent.accounts, sent.plan, late]);
    await writeText(late, 'Late report, rewritten.');
    expect(await changed(s.ana)).toEqual([]);
  });

  test('not a meeting more than a week out, called off or started', async () => {
    const s = await board();
    const far = await changedMeeting(s, 8);
    const canceled = await changedMeeting(s);
    const started = await changedMeeting(s);
    const listed = await changedMeeting(s);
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
    const listedIds = await ids(s.ana);
    expect(listedIds).toEqual([listed.id]);
    expect(listedIds).not.toContain(far.id);
  });

  test('a changed paper on a private board the organiser cannot open is not counted', async () => {
    const s = await board();
    const m = await meeting(s, { sent: false });
    const hush = await request(`${s.ws}/projects`, {
      method: 'POST',
      actor: s.owner,
      payload: { name: 'Hush', key: 'HUSH', private: true },
    });
    expect(hush.statusCode).toBe(201);
    const secret = await document(s, SECRET, { projectId: hush.json().project.id });
    await setPapers(m.url, s.owner, [m.accounts, m.plan, secret]);
    await send(m.url, s.ana);
    await writeText(secret, `${SECRET}, rewritten.`);
    expect(await changed(s.ana)).toEqual([]);
    expect(await changed(s.owner)).toMatchObject([{ meetingId: m.id, changed: 1 }]);

    await writeText(m.accounts, 'Accounts, rewritten.');
    const got = await request('/me/papers-changed', { actor: s.ana });
    expect(got.body).not.toContain('Quillfeather');
    expect(got.body).not.toContain('Accounts');
    expect(got.json().meetings).toMatchObject([{ meetingId: m.id, changed: 1 }]);
    expect(await changed(s.owner)).toMatchObject([{ meetingId: m.id, changed: 2 }]);
  });

  test('not for someone removed from the workspace', async () => {
    const s = await board();
    await changedMeeting(s);
    const removed = await request(`${s.ws}/members/${s.ana.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
    expect(await changed(s.ana)).toEqual([]);
  });

  test('never another workspace’s meetings', async () => {
    const s = await board();
    const mine = await changedMeeting(s);
    const other = await createActor('Other');
    const colleague = await createActor('Colleague');
    const elsewhere = await createWorkspace(other, 'Elsewhere');
    await addMember(other, elsewhere.id, colleague, 'MEMBER');
    const theirWs = `/workspaces/${elsewhere.id}`;
    const made = await request(`${theirWs}/meetings`, {
      method: 'POST',
      actor: other,
      payload: {
        title: 'Their board',
        startsAt: new Date(Date.now() + 2 * DAY_MS),
        attendeeIds: [colleague.id],
      },
    });
    expect(made.statusCode).toBe(201);
    const theirs = made.json().meeting.id as string;
    const doc = await request(`${theirWs}/documents`, {
      method: 'POST',
      actor: other,
      payload: { title: 'Their accounts' },
    });
    const docId = doc.json().document.id as string;
    await writeText(docId, 'Their accounts, as first written.');
    const theirUrl = `${theirWs}/meetings/${theirs}`;
    await setPapers(theirUrl, other, [docId]);
    await send(theirUrl, other);
    await writeText(docId, 'Their accounts, rewritten.');
    expect(await ids(s.ana)).toEqual([mine.id]);
    expect(await ids(s.owner)).toEqual([mine.id]);
    expect(await ids(other)).toEqual([theirs]);
  });
});
