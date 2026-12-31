import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import { committeeMembers, committees, WORKSPACE_EXPORT_JOB } from '@robis/database';
import { localDiskStorage, readZip } from '@robis/storage';
import { eq } from 'drizzle-orm';
import { board, created, makeDocument, register } from './committees-fixture.ts';
import {
  ACTOR_PASSWORD,
  type Actor,
  closeHarness,
  getHarness,
  MEDIA_ROOT,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Board committees leave with a workspace export, with who sits on each by
 * person and never anyone who has left; the committees a person sits on
 * are in their account copy; and deleting an account takes them off every
 * committee and clears them as chair, the committees staying.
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

/** A board with Audit (chaired by Ana, Ben and the admin on it) and Remuneration (Ben chairs, Ana on it). */
async function seated() {
  const s = await board();
  const terms = await makeDocument(s, s.owner, 'Audit terms of reference');
  const audit = await created(s, s.owner, {
    name: 'Audit',
    purpose: 'Oversees the accounts.',
    chairId: s.ana.id,
    memberIds: [s.ben.id, s.admin.id],
    termsDocumentId: terms,
    termsReviewOn: '2027-06-30',
  });
  const pay = await created(s, s.owner, {
    name: 'Remuneration',
    chairId: s.ben.id,
    memberIds: [s.ana.id],
  });
  return { ...s, terms, audit, pay };
}

describe('a workspace export', () => {
  test('holds each committee and who sits on it by person, never anyone who has left', async () => {
    const s = await seated();
    const left = await request(`${s.ws}/members/me`, { method: 'DELETE', actor: s.ben });
    expect(left.statusCode).toBe(204);
    const zip = await downloaded(s.owner, s.workspace.id);
    expect(zip.lines('committees.jsonl')).toMatchObject([
      {
        type: 'committee',
        id: s.audit.id,
        name: 'Audit',
        purpose: 'Oversees the accounts.',
        chairId: s.ana.id,
        chairName: 'Ana',
        termsDocumentId: s.terms,
        termsReviewOn: '2027-06-30',
      },
      { type: 'committee', id: s.pay.id, name: 'Remuneration', chairId: null, chairName: null },
      { type: 'member', userId: s.admin.id, name: 'Adam Admin', committee: 'Audit' },
      { type: 'member', userId: s.ana.id, name: 'Ana', committeeId: s.pay.id },
    ]);
    expect(zip.lines('committees.jsonl')).toHaveLength(4);
    expect(zip.text.get('committees.jsonl')).not.toContain(s.ben.id);
    expect(zip.text.get('README.txt')).toContain('committees.jsonl');
  });
});

describe('an account copy', () => {
  test('lists the committees you sit on and whether you chair them, never who else does', async () => {
    const s = await seated();
    const got = await request('/me/export', {
      method: 'POST',
      actor: s.ana,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(got.statusCode).toBe(200);
    expect(got.json().committees).toEqual([
      { workspace: 'Harbour Trust', name: 'Audit', role: 'chair' },
      { workspace: 'Harbour Trust', name: 'Remuneration', role: 'member' },
    ]);
    const owners = await request('/me/export', {
      method: 'POST',
      actor: s.owner,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(owners.json().committees).toEqual([]);
  });
});

describe('deleting an account', () => {
  test('takes the person off every committee and clears them as chair; the committees stay', async () => {
    const s = await seated();
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: s.ana,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    const places = await ownerDb
      .select({ userId: committeeMembers.userId })
      .from(committeeMembers)
      .where(eq(committeeMembers.userId, s.ana.id));
    expect(places).toEqual([]);
    const [audit] = await ownerDb
      .select({ chairId: committees.chairId })
      .from(committees)
      .where(eq(committees.id, s.audit.id));
    expect(audit).toEqual({ chairId: null });
    const read = await register(s, s.admin);
    expect(read.committees.map((c) => [c.name, c.chair?.name ?? null, c.members.length])).toEqual([
      ['Audit', null, 2],
      ['Remuneration', 'Ben', 0],
    ]);
  });
});
