import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import { WORKSPACE_EXPORT_JOB } from '@robis/database';
import { localDiskStorage, readZip } from '@robis/storage';
import {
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
 * A meeting's papers leave with a workspace export: each paper whose
 * document the export holds, in order, with how many marked it as read,
 * and never who did.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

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
  const text = new Map(entries.map((e) => [e.name, new TextDecoder().decode(e.data)]));
  return {
    text,
    lines: (name: string) =>
      (text.get(name) ?? '')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

describe('a workspace export', () => {
  test('holds each meeting’s papers in order, with how many read them and not who', async () => {
    const owner = await createActor('Owner');
    const ana = await createActor('Ana');
    const workspace = await createWorkspace(owner, 'Harbour Trust');
    await addMember(owner, workspace.id, ana, 'MEMBER');
    const ws = `/workspaces/${workspace.id}`;
    const doc = async (title: string) =>
      (
        await request(`${ws}/documents`, { method: 'POST', actor: owner, payload: { title } })
      ).json().document.id as string;
    const accounts = await doc('Accounts');
    const plan = await doc('Plan');
    const meeting = (
      await request(`${ws}/meetings`, {
        method: 'POST',
        actor: owner,
        payload: { title: 'AGM', startsAt: new Date(Date.now() + 3_600_000) },
      })
    ).json().meeting.id as string;
    const papers = `${ws}/meetings/${meeting}/papers`;
    const set = await request(papers, {
      method: 'PUT',
      actor: owner,
      payload: { documentIds: [plan, accounts] },
    });
    expect(set.statusCode).toBe(200);
    expect(
      (await request(`${papers}/${plan}/read`, { method: 'POST', actor: ana })).statusCode,
    ).toBe(204);

    const zip = await downloaded(owner, workspace.id);
    const rows = zip
      .lines('meeting-papers.jsonl')
      .sort((a, b) => Number(a.position) - Number(b.position));
    expect(rows).toMatchObject([
      { meetingId: meeting, documentId: plan, position: 0, readCount: 1 },
      { meetingId: meeting, documentId: accounts, position: 1, readCount: 0 },
    ]);
    for (const row of rows) expect(row).not.toHaveProperty('sentTextHash');
    expect(zip.text.get('meeting-papers.jsonl')).not.toContain(ana.id);
    expect(zip.text.get('README.txt')).toContain('meeting-papers.jsonl');
  });
});
