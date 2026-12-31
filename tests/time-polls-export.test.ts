import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import { timePollAnswers, WORKSPACE_EXPORT_JOB } from '@robis/database';
import { localDiskStorage, readZip } from '@robis/storage';
import { eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  MEDIA_ROOT,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * "Find a time" polls leave with a workspace export, their times counted
 * and never who said which; each person's own answers leave in their
 * account copy, and go with their account.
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

/** A poll Ana made, asking Ben, who said yes to its first time and no to its second. */
async function answeredPoll() {
  const owner = await createActor('Owner');
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  await addMember(owner, workspace.id, ana, 'MEMBER');
  await addMember(owner, workspace.id, ben, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const first = new Date(Date.now() + 24 * 3_600_000);
  first.setUTCMinutes(0, 0, 0);
  const second = new Date(first.getTime() + 3_600_000);
  const made = await request(`${ws}/time-polls`, {
    method: 'POST',
    actor: ana,
    payload: {
      title: 'Planning day',
      durationMinutes: 30,
      timeZone: 'UTC',
      options: [first.toISOString(), second.toISOString()],
      peopleIds: [ben.id],
    },
  });
  expect(made.statusCode).toBe(201);
  const poll = made.json().poll as { id: string; options: { id: string }[] };
  const answered = await request(`${ws}/time-polls/${poll.id}/answers`, {
    method: 'PUT',
    actor: ben,
    payload: {
      answers: [
        { optionId: poll.options[0]!.id, answer: 'yes' },
        { optionId: poll.options[1]!.id, answer: 'no' },
      ],
    },
  });
  expect(answered.statusCode).toBe(200);
  return { owner, ana, ben, workspace, poll, first, second };
}

describe('a workspace export', () => {
  test('holds each poll with its times counted, and not who said which', async () => {
    const s = await answeredPoll();
    const lines = await exported(s.owner, s.workspace.id);
    const polls = lines('time-polls.jsonl');
    expect(polls).toHaveLength(1);
    expect(polls[0]).toMatchObject({
      id: s.poll.id,
      title: 'Planning day',
      createdBy: s.ana.id,
      asked: 2,
      options: [
        { startsAt: s.first.toISOString(), yes: 1, maybe: 0, no: 0 },
        { startsAt: s.second.toISOString(), yes: 0, maybe: 0, no: 1 },
      ],
    });
    expect(JSON.stringify(polls)).not.toContain(s.ben.id);
  });
});

describe('a person’s own copy', () => {
  test('holds their answers, never the poll’s words, and they go with the account', async () => {
    const s = await answeredPoll();
    const copy = await request('/me/export', {
      method: 'POST',
      actor: s.ben,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(copy.statusCode).toBe(200);
    expect(copy.json().timePollAnswers).toEqual([
      {
        workspace: 'Harbour Trust',
        startsAt: s.first.toISOString(),
        answer: 'yes',
        answeredAt: expect.any(String),
      },
      {
        workspace: 'Harbour Trust',
        startsAt: s.second.toISOString(),
        answer: 'no',
        answeredAt: expect.any(String),
      },
    ]);
    expect(JSON.stringify(copy.json().timePollAnswers)).not.toContain('Planning day');

    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: s.ben,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(gone.statusCode).toBeLessThan(300);
    const { ownerDb } = await getHarness();
    const left = await ownerDb
      .select()
      .from(timePollAnswers)
      .where(eq(timePollAnswers.userId, s.ben.id));
    expect(left).toEqual([]);
  });
});
