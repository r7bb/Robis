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
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * The register of interests leaves with a workspace export: each entry with
 * whose it is, its kind, description, the day it began and the name it
 * watches for, and when each person last confirmed their register.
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
  test('holds the register of interests: entries and confirmations', async () => {
    const owner = await createActor('Owner');
    const ana = await createActor('Ana');
    const workspace = await createWorkspace(owner, 'Harbour Trust');
    await turnOnOrganizationMode(owner, workspace.id);
    await addMember(owner, workspace.id, ana, 'MEMBER');
    const ws = `/workspaces/${workspace.id}`;
    const made = await request(`${ws}/interests`, {
      method: 'POST',
      actor: ana,
      payload: {
        kind: 'shareholding',
        description: 'Shares in a family bakery',
        since: '2020-06-01',
        watchFor: 'Crumb and Co',
      },
    });
    expect(made.statusCode).toBe(201);
    const confirmed = await request(`${ws}/interests/confirm`, { method: 'POST', actor: ana });
    expect(confirmed.statusCode).toBe(200);

    const zip = await downloaded(owner, workspace.id);
    expect(zip.lines('interest-register.jsonl')).toMatchObject([
      {
        type: 'entry',
        id: made.json().entry.id,
        userId: ana.id,
        name: 'Ana',
        kind: 'shareholding',
        description: 'Shares in a family bakery',
        since: '2020-06-01',
      },
      { type: 'confirmation', userId: ana.id, name: 'Ana' },
    ]);
    expect(zip.lines('interest-register.jsonl')[0]).not.toHaveProperty('watchFor');
    expect(zip.text.get('README.txt')).toContain('interest-register.jsonl');
  });
});
