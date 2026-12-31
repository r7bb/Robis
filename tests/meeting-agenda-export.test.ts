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
 * A meeting's agenda leaves with a workspace export: every item in order,
 * with its purpose, minutes, presenter, notes and document.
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
  test('holds each meeting’s agenda items in order', async () => {
    const owner = await createActor('Owner');
    const ana = await createActor('Ana');
    const workspace = await createWorkspace(owner, 'Harbour Trust');
    await addMember(owner, workspace.id, ana, 'MEMBER');
    const ws = `/workspaces/${workspace.id}`;
    const plan = (
      await request(`${ws}/documents`, { method: 'POST', actor: owner, payload: { title: 'Plan' } })
    ).json().document.id as string;
    const meeting = (
      await request(`${ws}/meetings`, {
        method: 'POST',
        actor: owner,
        payload: { title: 'AGM', startsAt: new Date(Date.now() + 3_600_000) },
      })
    ).json().meeting.id as string;
    const set = await request(`${ws}/meetings/${meeting}/agenda`, {
      method: 'PUT',
      actor: owner,
      payload: {
        items: [
          { title: 'Welcome', purpose: 'information', minutes: 5 },
          {
            title: 'Plan',
            purpose: 'decision',
            presenterId: ana.id,
            documentId: plan,
            notes: 'Vote',
          },
        ],
      },
    });
    expect(set.statusCode).toBe(200);

    const zip = await downloaded(owner, workspace.id);
    expect(zip.lines('meeting-agenda.jsonl')).toMatchObject([
      { meetingId: meeting, position: 0, title: 'Welcome', purpose: 'information', minutes: 5 },
      {
        meetingId: meeting,
        position: 1,
        title: 'Plan',
        purpose: 'decision',
        minutes: null,
        presenterId: ana.id,
        documentId: plan,
        notes: 'Vote',
      },
    ]);
    expect(zip.text.get('README.txt')).toContain('meeting-agenda.jsonl');
  });
});
