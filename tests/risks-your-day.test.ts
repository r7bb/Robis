import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import { risks, WORKSPACE_EXPORT_JOB } from '@robis/database';
import { localDiskStorage, readZip } from '@robis/storage';
import { eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  closeHarness,
  getHarness,
  MEDIA_ROOT,
  request,
  resetDatabase,
} from './harness.ts';
import { added, changeRisk, office } from './risks-fixture.ts';

/**
 * The risk register beyond its page: Your day lists the risks you own whose
 * review day has come; a workspace export holds the register; a person's
 * own copy names the risks they own where they still belong; an account
 * that goes leaves its risks without an owner.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const TODAY = '2027-03-10';

type Review = { key: string; title: string; reviewOn: string; workspaceName: string };

async function reviews(actor: Actor, on = TODAY): Promise<Review[]> {
  const got = await request(`/me/risk-reviews?on=${on}`, { actor });
  expect(got.statusCode).toBe(200);
  return got.json().risks as Review[];
}

describe('Your day', () => {
  test('lists the risks you own whose review day has come, the longest waiting first', async () => {
    const s = await office();
    const base = { likelihood: 3, impact: 3, ownerId: s.ben.id };
    await added(s, s.ana, { ...base, title: 'Due today', reviewOn: TODAY });
    await added(s, s.ana, { ...base, title: 'Long overdue', reviewOn: '2027-01-02' });
    await added(s, s.ana, { ...base, title: 'Next week', reviewOn: '2027-03-17' });
    await added(s, s.ana, { ...base, title: 'No day' });
    await added(s, s.ana, { ...base, title: 'Closed', reviewOn: '2027-01-01', status: 'closed' });
    await added(s, s.ana, { ...base, title: 'Ana’s', reviewOn: TODAY, ownerId: s.ana.id });
    const listed = await reviews(s.ben);
    expect(listed.map((r) => r.title)).toEqual(['Long overdue', 'Due today']);
    expect(listed[0]).toMatchObject({ key: 'RISK-2', workspaceName: 'Harbour Trust' });
    expect((await reviews(s.ana)).map((r) => r.title)).toEqual(['Ana’s']);
  });

  test('a risk closed, or handed to someone else, leaves the list', async () => {
    const s = await office();
    const base = { likelihood: 3, impact: 3, ownerId: s.ben.id, reviewOn: TODAY };
    const first = await added(s, s.ana, { ...base, title: 'First' });
    const second = await added(s, s.ana, { ...base, title: 'Second' });
    await changeRisk(s, s.ana, first.id, { status: 'closed' });
    await changeRisk(s, s.ana, second.id, { ownerId: s.ana.id });
    expect(await reviews(s.ben)).toEqual([]);
  });

  test('none for a workspace you have left, and none for an agent', async () => {
    const s = await office();
    await added(s, s.ana, {
      title: 'Ben’s',
      likelihood: 2,
      impact: 2,
      ownerId: s.ben.id,
      reviewOn: TODAY,
    });
    const removed = await request(`${s.ws}/members/${s.ben.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
    expect(await reviews(s.ben)).toEqual([]);
    const asAgent = await request(`/me/risk-reviews?on=${TODAY}`, { headers: s.agent.headers });
    expect(asAgent.json().risks ?? []).toEqual([]);
  });
});

describe('an account that goes', () => {
  test('leaves its risks in the register, without an owner', async () => {
    const s = await office();
    const risk = await added(s, s.ana, {
      title: 'Supplier fails',
      likelihood: 3,
      impact: 4,
      ownerId: s.ben.id,
    });
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: s.ben,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb.select().from(risks).where(eq(risks.id, risk.id));
    expect(row?.ownerId).toBeNull();
    const got = await request(`${s.ws}/risks/${risk.id}`, { actor: s.ana });
    expect(got.json().risk).toMatchObject({ ownerId: null, ownerName: null });
  });
});

describe('a workspace export', () => {
  test('holds every risk with its key, and the README says what the file is', async () => {
    const s = await office();
    await added(s, s.ana, { title: 'Supplier fails', likelihood: 3, impact: 4, ownerId: s.ben.id });
    await added(s, s.ana, { title: 'Hall floods', likelihood: 1, impact: 5, status: 'closed' });
    const base = `${s.ws}/exports`;
    const asked = await request(base, { method: 'POST', actor: s.owner });
    expect(asked.statusCode).toBe(202);
    const { db } = await getHarness();
    await runApiJobs(
      db,
      'test-runner',
      { error() {} },
      {
        [WORKSPACE_EXPORT_JOB]: (payload) =>
          runExportJob(db, localDiskStorage(MEDIA_ROOT), payload),
      },
    );
    const exportId = asked.json().export.id as string;
    const url = (
      await request(`${base}/${exportId}/link`, { method: 'POST', actor: s.owner })
    ).json().url as string;
    const got = await request(url.replace(/^\/api/, ''), { actor: s.owner });
    const entries = readZip(new Uint8Array(got.rawPayload), 10_000_000);
    const text = new Map(entries.map((e) => [e.name, new TextDecoder().decode(e.data)]));
    const rows = (text.get('risks.jsonl') ?? '')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(rows.map((row) => row.key).sort()).toEqual(['RISK-1', 'RISK-2']);
    expect(rows.find((row) => row.key === 'RISK-1')).toMatchObject({
      title: 'Supplier fails',
      likelihood: 3,
      impact: 4,
      ownerId: s.ben.id,
      status: 'open',
    });
    expect(text.get('README.txt')).toContain('risks.jsonl');
  });
});

describe('a person’s own copy', () => {
  test('names the risks they own, only where they still belong', async () => {
    const s = await office();
    await added(s, s.ana, { title: 'Supplier fails', likelihood: 3, impact: 4, ownerId: s.ben.id });
    await added(s, s.ana, { title: 'Not Ben’s', likelihood: 3, impact: 4 });
    const copy = async () => {
      const got = await request('/me/export', {
        method: 'POST',
        actor: s.ben,
        payload: { password: ACTOR_PASSWORD },
      });
      expect(got.statusCode).toBe(200);
      return got.json().risksOwned;
    };
    expect(await copy()).toEqual([
      { workspace: 'Harbour Trust', title: 'Supplier fails', status: 'open', key: 'RISK-1' },
    ]);
    const removed = await request(`${s.ws}/members/${s.ben.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
    expect(await copy()).toEqual([]);
  });
});
