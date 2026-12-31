import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import {
  documentText,
  loadDocument,
  meetingProxies,
  meetings,
  WORKSPACE_EXPORT_JOB,
} from '@robis/database';
import { seatToday } from '@robis/shared';
import { localDiskStorage, readZip } from '@robis/storage';
import { asc, eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  closeHarness,
  getHarness,
  MEDIA_ROOT,
  request,
  resetDatabase,
} from './harness.ts';
import {
  allowProxies,
  appoint,
  byProxy,
  call,
  inDebate,
  meetingIn,
  ok,
  present,
  type Trust,
  trust,
} from './proxies-fixture.ts';

/**
 * How proxies end and where they go: leaving, being removed, being made a
 * guest or losing the voting seat ends the proxies a person gave or holds
 * for meetings not yet started (a meeting under way keeps its record);
 * deleting an account removes them all. Drafted minutes name the seat and
 * the proxy, a workspace export keeps them without instructions, and an
 * account copy holds those you gave or hold, with your own instructions.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const HOUR = 3_600_000;
const INSTRUCTIONS = 'Vote yes on the boathouse.';

/** The meeting moved to have begun `hours` ago. */
async function begin(meetingId: string, hours = 1) {
  const { ownerDb } = await getHarness();
  const at = new Date(Date.now() - hours * HOUR);
  await ownerDb.update(meetings).set({ startsAt: at }).where(eq(meetings.id, meetingId));
}

/** Who gives and holds proxies in the workspace, by meeting and seat. */
async function proxiesIn(s: Trust) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({
      meetingId: meetingProxies.meetingId,
      appointedBy: meetingProxies.appointedBy,
      proxyUserId: meetingProxies.proxyUserId,
    })
    .from(meetingProxies)
    .where(eq(meetingProxies.workspaceId, s.workspace.id))
    .orderBy(asc(meetingProxies.createdAt));
}

/**
 * Two meetings: the board's own, an hour ahead, and one already under way.
 * At each, Ben names Cy his proxy and Ana names Ben hers.
 */
async function twoMeetings() {
  const s = await trust();
  await allowProxies(s);
  const later = await meetingIn(s.ws, s.chair, 'Board, 28 January', 2);
  for (const mtg of [s.mtg, later.mtg]) {
    await ok(await appoint(s, s.ben, s.cy, { instructions: INSTRUCTIONS }, mtg), 201);
    await ok(await appoint(s, s.ana, s.ben, {}, mtg), 201);
  }
  // The board's own meeting has begun: its proxies are its record now.
  await begin(s.meetingId);
  return { ...s, later };
}

const left = (rows: Awaited<ReturnType<typeof proxiesIn>>) =>
  rows.map((row) => [row.meetingId, row.appointedBy, row.proxyUserId]);

describe('proxies end', () => {
  test('when someone leaves: those they gave or hold for meetings not yet started', async () => {
    const s = await twoMeetings();
    const gone = await request(`${s.ws}/members/me`, { method: 'DELETE', actor: s.ben });
    expect(gone.statusCode).toBe(204);
    expect(left(await proxiesIn(s))).toEqual([
      [s.meetingId, s.ben.id, s.cy.id],
      [s.meetingId, s.ana.id, s.ben.id],
    ]);
  });

  test('when someone is removed', async () => {
    const s = await twoMeetings();
    const removed = await request(`${s.ws}/members/${s.cy.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBe(204);
    expect(left(await proxiesIn(s))).toEqual([
      [s.meetingId, s.ben.id, s.cy.id],
      [s.meetingId, s.ana.id, s.ben.id],
      [s.later.id, s.ana.id, s.ben.id],
    ]);
  });

  test('when someone is made a guest, and none comes back with a new role', async () => {
    const s = await twoMeetings();
    for (const role of ['GUEST', 'MEMBER']) {
      const changed = await request(`${s.ws}/members/${s.cy.id}`, {
        method: 'PATCH',
        actor: s.owner,
        payload: { role },
      });
      expect(changed.statusCode).toBe(200);
    }
    expect(left(await proxiesIn(s))).toEqual([
      [s.meetingId, s.ben.id, s.cy.id],
      [s.meetingId, s.ana.id, s.ben.id],
      [s.later.id, s.ana.id, s.ben.id],
    ]);
  });

  test('when the voting seat is lost before the meeting’s day', async () => {
    const s = await trust();
    await allowProxies(s);
    const ahead = await meetingIn(s.ws, s.chair, 'Annual meeting', 72);
    await ok(await appoint(s, s.ben, s.cy, {}, ahead.mtg), 201);
    await ok(await appoint(s, s.ana, s.cy, {}, ahead.mtg), 201);
    // Ben's term ends today, before the meeting's day: his proxy goes.
    const ended = await request(
      `${s.ws}/seats/${s.seats.treasurer.id}/terms/${s.seats.treasurer.termId}/end`,
      { method: 'POST', actor: s.owner, payload: { endsOn: seatToday() } },
    );
    expect(ended.statusCode).toBe(200);
    expect(left(await proxiesIn(s))).toEqual([[ahead.id, s.ana.id, s.cy.id]]);
    // The Secretary no longer votes: Cy holds no voting seat, so Ana's proxy goes too.
    const unvoting = await request(`${s.ws}/seats/${s.seats.secretary.id}`, {
      method: 'PATCH',
      actor: s.owner,
      payload: { voting: false },
    });
    expect(unvoting.statusCode).toBe(200);
    expect(await proxiesIn(s)).toEqual([]);
  });

  test('when an account is deleted: every proxy it gave or held, the instructions with them', async () => {
    const s = await twoMeetings();
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: s.ben,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    expect(await proxiesIn(s)).toEqual([]);
  });
});

/** Draft the meeting's minutes as its chair, and read the attendance part. */
async function attendance(s: Trust, meetingId: string) {
  const made = await request(`${s.ws}/meetings/${meetingId}/minutes`, {
    method: 'POST',
    actor: s.chair,
  });
  expect(made.statusCode).toBe(201);
  const { db } = await getHarness();
  const text = documentText(await loadDocument(db, made.json().minutes.document.id));
  const start = text.indexOf('## Attendance\n\n') + '## Attendance\n\n'.length;
  return text.slice(start, text.indexOf('\n\n## Agenda'));
}

describe('drafted minutes', () => {
  test('list each seat that voted by proxy and through whom, never the instructions', async () => {
    const s = await trust();
    await allowProxies(s);
    await ok(await appoint(s, s.ben, s.cy, { instructions: INSTRUCTIONS }), 201);
    await present(s, [s.ana, s.cy]);
    const id = await inDebate(s, 'Sell the old boathouse.');
    await ok(await call(`${s.ws}/motions/${id}/vote`, s.chair, 'POST', { method: 'roll_call' }));
    await ok(await byProxy(s, id, s.cy, s.seats.treasurer.id, 'yes'));
    await ok(await call(`${s.ws}/motions/${id}/close`, s.chair, 'POST', {}));
    await begin(s.meetingId);
    const part = await attendance(s, s.meetingId);
    expect(part).toBe(
      'Present: Ana, Cy.\n\nAbsent: Ben.\n\nTreasurer, by proxy (Cy).\n\nQuorum: 2 of 3 voting seats present, 2 needed. Quorum was met.',
    );
    expect(part).not.toContain('boathouse');
  });

  test('leave out a proxy whose holder came', async () => {
    const s = await trust();
    await allowProxies(s);
    await ok(await appoint(s, s.ben, s.cy), 201);
    await begin(s.meetingId);
    await present(s, [s.ana, s.ben, s.cy]);
    expect(await attendance(s, s.meetingId)).not.toContain('by proxy');
  });
});

const quiet = { error() {} };

async function downloaded(actor: Actor, workspaceId: string) {
  const base = `/workspaces/${workspaceId}/exports`;
  const asked = await request(base, { method: 'POST', actor });
  expect(asked.statusCode).toBe(202);
  const { db } = await getHarness();
  await runApiJobs(db, 'test-runner', quiet, {
    [WORKSPACE_EXPORT_JOB]: (payload) => runExportJob(db, localDiskStorage(MEDIA_ROOT), payload),
  });
  const exportId = asked.json().export.id as string;
  const url = (await request(`${base}/${exportId}/link`, { method: 'POST', actor })).json()
    .url as string;
  const got = await request(url.replace(/^\/api/, ''), { actor });
  expect(got.statusCode).toBe(200);
  const entries = readZip(new Uint8Array(got.rawPayload), 10_000_000);
  return new Map(entries.map((e) => [e.name, new TextDecoder().decode(e.data)]));
}

describe('a workspace export', () => {
  test('holds each proxy, who appointed and who votes, never the instructions', async () => {
    const s = await trust();
    await allowProxies(s);
    await ok(await appoint(s, s.ben, s.cy, { instructions: INSTRUCTIONS }), 201);
    const files = await downloaded(s.owner, s.workspace.id);
    const lines = (files.get('meeting-proxies.jsonl') ?? '')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(lines).toEqual([
      expect.objectContaining({
        meetingId: s.meetingId,
        seatId: s.seats.treasurer.id,
        appointedBy: s.ben.id,
        proxyUserId: s.cy.id,
      }),
    ]);
    expect(lines[0]).not.toHaveProperty('instructions');
    expect(files.get('meeting-proxies.jsonl')).not.toContain('boathouse');
    expect(files.get('README.txt')).toContain('meeting-proxies.jsonl');
  });
});

describe('an account copy', () => {
  test('holds the proxies you gave, with your instructions, and those you hold, without theirs', async () => {
    const s = await trust();
    await allowProxies(s);
    await ok(await appoint(s, s.ben, s.cy, { instructions: INSTRUCTIONS }), 201);
    await ok(await appoint(s, s.cy, s.ana, { instructions: 'Abstain throughout.' }), 201);
    const copy = async (actor: Actor) => {
      const got = await request('/me/export', {
        method: 'POST',
        actor,
        payload: { password: ACTOR_PASSWORD },
      });
      expect(got.statusCode).toBe(200);
      return got.json().proxies as Record<string, unknown>[];
    };
    const base = { workspace: 'Harbour Trust', meeting: 'Board, 14 January' };
    expect(await copy(s.ben)).toEqual([
      expect.objectContaining({
        ...base,
        seat: 'Treasurer',
        role: 'gave',
        appointedBy: 'Ben',
        proxy: 'Cy',
        instructions: INSTRUCTIONS,
      }),
    ]);
    expect(await copy(s.cy)).toEqual([
      expect.objectContaining({
        seat: 'Secretary',
        role: 'gave',
        instructions: 'Abstain throughout.',
      }),
      expect.objectContaining({ seat: 'Treasurer', role: 'hold', proxy: 'Cy', instructions: null }),
    ]);
    expect(await copy(s.dee)).toEqual([]);
  });
});
