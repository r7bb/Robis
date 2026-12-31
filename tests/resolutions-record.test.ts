import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import { WORKSPACE_EXPORT_JOB } from '@robis/database';
import { localDiskStorage, readZip } from '@robis/storage';
import {
  ACTOR_PASSWORD,
  type Actor,
  closeHarness,
  getHarness,
  MEDIA_ROOT,
  request,
  resetDatabase,
} from './harness.ts';
import { answered, board, proposed, read, seatOf } from './resolutions-setup.ts';

/**
 * Written resolutions are on the record: they leave with a workspace
 * export, each seat's answer with who gave it, and an answer stays when
 * its giver deletes their account, under "Deleted user", as a roll call
 * vote does.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const quiet = { error() {} };

async function exported(actor: Actor, workspaceId: string) {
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
  const text = new Map(entries.map((e) => [e.name, new TextDecoder().decode(e.data)]));
  return (name: string) =>
    (text.get(name) ?? '')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
}

describe('the record', () => {
  test('a workspace export holds each resolution and every seat’s answer', async () => {
    const s = await board();
    const made = await proposed(s, s.ana);
    await answered(s, made.id, s.ana, { seatId: s.seats.president.id, answer: 'agree' });
    const done = await answered(s, made.id, s.ben, {
      seatId: s.seats.treasurer.id,
      answer: 'agree',
    });
    const lines = await exported(s.owner, s.workspaceId);
    expect(lines('resolutions.jsonl')).toMatchObject([
      { id: made.id, state: 'passed', rule: 'majority', decisionId: done.decision!.id },
    ]);
    const seats = lines('resolution-seats.jsonl');
    expect(seats).toHaveLength(3);
    expect(seats.find((row) => row.seatId === s.seats.president.id)).toMatchObject({
      answer: 'agree',
      answeredBy: s.ana.id,
    });
  });

  test('an answer stays when its giver deletes their account, under “Deleted user”', async () => {
    const s = await board();
    const made = await proposed(s, s.ana);
    await answered(s, made.id, s.ben, { seatId: s.seats.treasurer.id, answer: 'disagree' });
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: s.ben,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    const after = await read(s, made.id, s.ana);
    expect(seatOf(after, s.seats.treasurer.id)).toMatchObject({
      answer: 'disagree',
      answeredByName: 'Deleted user',
      holderId: null,
    });
    expect(after.counts).toMatchObject({ disagree: 1, waiting: 2 });
  });
});
