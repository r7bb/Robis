import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import {
  auditEvents,
  documentText,
  loadDocument,
  meetings,
  WORKSPACE_EXPORT_JOB,
} from '@robis/database';
import { localDiskStorage, readZip } from '@robis/storage';
import { eq } from 'drizzle-orm';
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
 * A meeting's notice period (organization mode): an owner or admin sets
 * the days of notice a meeting asks for; a meeting made, or moved, with
 * fewer days to its start carries short notice in the list, the pack and
 * the drafted minutes. Off, or outside organization mode, nothing is
 * short; another workspace is never touched.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A start some days and an hour ahead, so the whole days given are exactly `days`. */
const daysOut = (days: number) => new Date(Date.now() + days * DAY + HOUR).toISOString();

type Caller = Actor | { authorization: string };

function setNotice(s: Trust, who: Caller, days: unknown) {
  return request(`${s.ws}/organization/meeting-notice`, {
    method: 'PUT',
    ...('authorization' in who ? { headers: who } : { actor: who }),
    payload: { days },
  });
}

async function noticeOf(s: Trust, days: number | null) {
  const set = await setNotice(s, s.owner, days);
  expect(set.statusCode).toBe(200);
  expect(set.json().meetingNoticeDays).toBe(days);
}

async function schedule(s: Trust, startsAt: string, title = 'Board meeting') {
  const made = await request(`${s.ws}/meetings`, {
    method: 'POST',
    actor: s.owner,
    payload: { title, startsAt },
  });
  expect(made.statusCode).toBe(201);
  return made.json().meeting.id as string;
}

/** The meeting as the list shows it to `who`. */
async function listed(s: Trust, meetingId: string, who: Actor = s.ana) {
  const list = await request(`${s.ws}/meetings`, { actor: who });
  expect(list.statusCode).toBe(200);
  const found = (list.json().meetings as { id: string; shortNotice: unknown }[]).find(
    (one) => one.id === meetingId,
  );
  expect(found).toBeDefined();
  return found!;
}

describe('setting the days of notice', () => {
  test('is an owner’s or admin’s, never a member’s, a guest’s or an agent’s', async () => {
    const s = await board();
    const workspace = await request(s.ws, { actor: s.ana });
    expect(workspace.json().workspace.meetingNoticeDays).toBe(null);

    // An agent is a member or a guest at most, and never changes this either way.
    for (const who of [s.ana, s.guest, s.agent]) {
      expect((await setNotice(s, who, 7)).statusCode).toBe(403);
    }

    expect((await setNotice(s, s.adm, 14)).statusCode).toBe(200);
    await noticeOf(s, 7);
    const after = await request(s.ws, { actor: s.ana });
    expect(after.json().workspace.meetingNoticeDays).toBe(7);
  });

  test('takes a whole number of days from 1 to 60, or null', async () => {
    const s = await board();
    for (const days of [0, 61, 2.5, '7']) {
      expect((await setNotice(s, s.owner, days)).statusCode).toBe(400);
    }
    await noticeOf(s, 1);
    await noticeOf(s, 60);
    await noticeOf(s, null);
  });

  test('is recorded in the trail when it changes, and only then', async () => {
    const s = await board();
    await noticeOf(s, 7);
    await noticeOf(s, 7);
    await noticeOf(s, null);
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.eventType, 'workspace.meeting_notice_set'))
      .orderBy(auditEvents.seq);
    expect(rows.map((row) => JSON.parse(row.payload))).toEqual([{ days: 7 }, { days: null }]);
  });

  test('is not there outside organization mode', async () => {
    const s = await board();
    const off = await request(`${s.ws}/organization`, {
      method: 'PUT',
      actor: s.owner,
      payload: { on: false },
    });
    expect(off.statusCode).toBe(200);
    expect((await setNotice(s, s.owner, 7)).statusCode).toBe(404);
  });
});

describe('short notice on a meeting', () => {
  test('a meeting two days out, with seven asked, is short; ten days out is not', async () => {
    const s = await board();
    await noticeOf(s, 7);
    const soon = await schedule(s, daysOut(2));
    const later = await schedule(s, daysOut(10));

    expect((await listed(s, soon)).shortNotice).toEqual({ givenDays: 2, askedDays: 7 });
    expect((await listed(s, later)).shortNotice).toBe(null);
    const pack = await request(`${s.ws}/meetings/${soon}/papers`, { actor: s.ana });
    expect(pack.statusCode).toBe(200);
    expect(pack.json().meeting.shortNotice).toEqual({ givenDays: 2, askedDays: 7 });
  });

  test('moving the start gives notice again; other edits do not', async () => {
    const s = await board();
    await noticeOf(s, 7);
    const id = await schedule(s, daysOut(3));
    const { ownerDb } = await getHarness();
    const longAgo = new Date(Date.now() - 60 * DAY);
    await ownerDb.update(meetings).set({ noticeGivenAt: longAgo }).where(eq(meetings.id, id));
    // Notice given two months ago: three days out is plenty.
    expect((await listed(s, id)).shortNotice).toBe(null);

    const renamed = await request(`${s.ws}/meetings/${id}`, {
      method: 'PATCH',
      actor: s.owner,
      payload: { title: 'Spring board meeting' },
    });
    expect(renamed.statusCode).toBe(200);
    const [kept] = await ownerDb
      .select({ at: meetings.noticeGivenAt })
      .from(meetings)
      .where(eq(meetings.id, id));
    expect(kept!.at.getTime()).toBe(longAgo.getTime());

    const moved = await request(`${s.ws}/meetings/${id}`, {
      method: 'PATCH',
      actor: s.owner,
      payload: { startsAt: daysOut(3) },
    });
    expect(moved.statusCode).toBe(200);
    expect((await listed(s, id)).shortNotice).toEqual({ givenDays: 3, askedDays: 7 });
  });

  test('nothing is short with the setting off, or with organization mode off', async () => {
    const s = await board();
    const id = await schedule(s, daysOut(2));
    expect((await listed(s, id)).shortNotice).toBe(null);

    await noticeOf(s, 7);
    expect((await listed(s, id)).shortNotice).toEqual({ givenDays: 2, askedDays: 7 });
    const off = await request(`${s.ws}/organization`, {
      method: 'PUT',
      actor: s.owner,
      payload: { on: false },
    });
    expect(off.statusCode).toBe(200);
    expect((await listed(s, id)).shortNotice).toBe(null);
  });

  test('another workspace is untouched', async () => {
    const s = await board();
    const other = await board();
    await noticeOf(s, 7);
    const theirs = await schedule(other, daysOut(2));
    expect((await listed(other, theirs)).shortNotice).toBe(null);
    const workspace = await request(other.ws, { actor: other.owner });
    expect(workspace.json().workspace.meetingNoticeDays).toBe(null);
  });
});

/** A meeting that began an hour ago, notice of it given `givenDays` days before its start. */
async function held(s: Trust, givenDays: number) {
  const id = await schedule(s, daysOut(1));
  const { ownerDb } = await getHarness();
  const startsAt = new Date(Date.now() - HOUR);
  await ownerDb
    .update(meetings)
    .set({ startsAt, noticeGivenAt: new Date(startsAt.getTime() - givenDays * DAY) })
    .where(eq(meetings.id, id));
  return id;
}

/** Draft the meeting's minutes as its chair, and read the attendance part. */
async function attendance(s: Trust, meetingId: string) {
  const made = await request(`${s.ws}/meetings/${meetingId}/minutes`, {
    method: 'POST',
    actor: s.owner,
  });
  expect(made.statusCode).toBe(201);
  const { db } = await getHarness();
  const text = documentText(await loadDocument(db, made.json().minutes.document.id));
  const start = text.indexOf('## Attendance\n\n') + '## Attendance\n\n'.length;
  return text.slice(start, text.indexOf('\n\n## Agenda'));
}

describe('drafted minutes', () => {
  test('say a meeting was called at short notice', async () => {
    const s = await board();
    await noticeOf(s, 7);
    const id = await held(s, 2);
    expect(await attendance(s, id)).toEndWith('Called at short notice: 2 days given, 7 asked.');
  });

  test('say nothing of notice when enough was given, or none is asked', async () => {
    const s = await board();
    await noticeOf(s, 7);
    const enough = await held(s, 8);
    expect(await attendance(s, enough)).not.toContain('short notice');
    await noticeOf(s, null);
    const unasked = await held(s, 2);
    expect(await attendance(s, unasked)).not.toContain('short notice');
  });
});

const quiet = { error() {} };

async function exported(s: Trust) {
  const base = `${s.ws}/exports`;
  const asked = await request(base, { method: 'POST', actor: s.owner });
  expect(asked.statusCode).toBe(202);
  const { db } = await getHarness();
  await runApiJobs(db, 'test-runner', quiet, {
    [WORKSPACE_EXPORT_JOB]: (payload) => runExportJob(db, localDiskStorage(MEDIA_ROOT), payload),
  });
  const exportId = asked.json().export.id as string;
  const url = (await request(`${base}/${exportId}/link`, { method: 'POST', actor: s.owner })).json()
    .url as string;
  const got = await request(url.replace(/^\/api/, ''), { actor: s.owner });
  expect(got.statusCode).toBe(200);
  const entries = readZip(new Uint8Array(got.rawPayload), 10_000_000);
  return new Map(entries.map((e) => [e.name, new TextDecoder().decode(e.data)]));
}

describe('the workspace export', () => {
  test('carries the days of notice and when each meeting’s notice was given', async () => {
    const s = await board();
    await noticeOf(s, 7);
    const id = await schedule(s, daysOut(2));
    const text = await exported(s);
    expect(JSON.parse(text.get('manifest.json')!).workspace.meetingNoticeDays).toBe(7);
    const rows = (text.get('meetings.jsonl') ?? '')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { id: string; noticeGivenAt: string });
    expect(rows.find((row) => row.id === id)?.noticeGivenAt).toBeString();
  });
});
