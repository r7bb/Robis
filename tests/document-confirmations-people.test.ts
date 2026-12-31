import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import {
  documentConfirmPeople,
  documentConfirmRounds,
  users,
  WORKSPACE_EXPORT_JOB,
} from '@robis/database';
import { localDiskStorage, readZip } from '@robis/storage';
import { eq } from 'drizzle-orm';
import {
  act,
  ask,
  confirmPath,
  makeDocument,
  names,
  type Office,
  office,
  read,
} from './document-confirmations-fixture.ts';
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
 * Read and confirm, as people come and go: a round counts only people in
 * the workspace today who may still open the document; Your day lists
 * what is asked of you; the round leaves with an export and its CSV; an
 * account that goes takes its confirmations with it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

/** A private board with Ana on it, and a document kept there. */
async function privateDocument(s: Office) {
  const made = await request(`${s.ws}/projects`, {
    method: 'POST',
    actor: s.owner,
    payload: { name: 'Board papers', key: 'BRD', private: true },
  });
  expect(made.statusCode).toBe(201);
  const projectId = made.json().project.id as string;
  const added = await request(`${s.ws}/projects/${projectId}/people`, {
    method: 'POST',
    actor: s.owner,
    payload: { userId: s.ana.id },
  });
  expect(added.statusCode).toBe(200);
  return { projectId, id: await makeDocument(s.owner, s.ws, { title: 'Board pay', projectId }) };
}

const mine = async (actor: Actor) => {
  const got = await request('/me/document-confirmations', { actor });
  expect(got.statusCode).toBe(200);
  return got.json().documents as { documentId: string; title: string; dueOn: string | null }[];
};

describe('a private board’s document', () => {
  test('everyone asks only its people; nobody else may be named', async () => {
    const s = await office();
    const doc = await privateDocument(s);
    const refused = await ask(s, s.owner, { userIds: [s.ben.id] }, doc.id);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('person_not_found');
    const asked = await ask(s, s.owner, { everyone: true }, doc.id);
    expect(asked.statusCode).toBe(201);
    expect(names(asked.json().round)).toEqual(['Ana', 'Olive Owner']);
    expect((await request(confirmPath(s, doc.id), { actor: s.ben })).statusCode).toBe(404);
  });

  test('someone taken off the board drops out of the count and the list', async () => {
    const s = await office();
    const doc = await privateDocument(s);
    await ask(s, s.owner, { everyone: true }, doc.id);
    const off = await request(`${s.ws}/projects/${doc.projectId}/people/${s.ana.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(off.statusCode).toBeLessThan(300);
    const round = (await read(s, s.owner, doc.id)).round;
    expect(names(round)).toEqual(['Olive Owner']);
    expect(round?.progress).toEqual({ confirmed: 0, total: 1 });
    expect(await mine(s.ana)).toEqual([]);
  });
});

describe('people who leave', () => {
  test('a member who leaves drops out of the counts', async () => {
    const s = await office();
    await ask(s, s.owner, { userIds: [s.ana.id, s.ben.id] });
    await act(s, s.ana, 'confirm');
    const removed = await request(`${s.ws}/members/${s.ana.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
    const round = (await read(s, s.owner)).round;
    expect(names(round)).toEqual(['Ben']);
    expect(round?.progress).toEqual({ confirmed: 0, total: 1 });
  });

  test('deleting your account takes your confirmations; rounds you asked stay, unsigned', async () => {
    const s = await office();
    await ask(s, s.ana, { userIds: [s.ana.id, s.ben.id] });
    await act(s, s.ana, 'confirm');
    const gone = await request('/auth/me', {
      method: 'DELETE',
      actor: s.ana,
      payload: { password: ACTOR_PASSWORD, workspaces: [] },
    });
    expect(gone.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    const left = await ownerDb
      .select()
      .from(documentConfirmPeople)
      .where(eq(documentConfirmPeople.userId, s.ana.id));
    expect(left).toEqual([]);
    const [round] = await ownerDb.select().from(documentConfirmRounds);
    expect(round?.askedBy).toBeNull();
    expect((await read(s, s.owner)).round?.askedByName).toBeNull();
  });
});

describe('Your day', () => {
  test('lists what is asked of you, soonest due first, until you confirm or it closes', async () => {
    const s = await office();
    const policy = await makeDocument(s.owner, s.ws, { title: 'Security policy' });
    const conduct = await makeDocument(s.owner, s.ws, { title: 'Code of conduct' });
    await ask(s, s.owner, { userIds: [s.ben.id] });
    await ask(s, s.owner, { userIds: [s.ben.id], dueOn: '2099-03-01' }, policy);
    await ask(s, s.owner, { userIds: [s.ben.id], dueOn: '2099-02-01' }, conduct);
    expect((await mine(s.ben)).map((d) => d.title)).toEqual([
      'Code of conduct',
      'Security policy',
      'Staff handbook',
    ]);
    await act(s, s.ben, 'confirm', conduct);
    await act(s, s.owner, 'close', policy);
    expect((await mine(s.ben)).map((d) => d.title)).toEqual(['Staff handbook']);
    expect(await mine(s.ana)).toEqual([]);
    // An agent has none.
    const asAgent = await request('/me/document-confirmations', { headers: s.agent.headers });
    expect(asAgent.json().documents ?? []).toEqual([]);
  });
});

describe('the CSV', () => {
  test('names each person counted, when and which version, with formulas kept as text', async () => {
    const s = await office();
    const { ownerDb } = await getHarness();
    await ownerDb.update(users).set({ name: '=HYPERLINK("x")' }).where(eq(users.id, s.ben.id));
    await ask(s, s.owner, { userIds: [s.ana.id, s.ben.id] });
    await act(s, s.ana, 'confirm');
    const got = await request(confirmPath(s, s.handbook, '/csv'), { actor: s.admin });
    expect(got.statusCode).toBe(200);
    const { fileName, csv } = got.json() as { fileName: string; csv: string };
    expect(fileName).toMatch(/^read-and-confirm-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toBe('Name,Username,Confirmed at,Version');
    expect(lines.find((line) => line.startsWith('"\'=HYPERLINK'))).toBeDefined();
    const ana = lines.find((line) => line.startsWith('Ana,'));
    expect(ana?.split(',')[3]).toHaveLength(12);
    expect((await request(confirmPath(s, s.handbook, '/csv'), { actor: s.guest })).statusCode).toBe(
      403,
    );
  });
});

describe('a workspace export', () => {
  test('holds every round and each person’s confirmation', async () => {
    const s = await office();
    await ask(s, s.owner, { userIds: [s.ana.id, s.ben.id] });
    await act(s, s.ana, 'confirm');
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
    const rows = (name: string) =>
      (text.get(name) ?? '')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    const [round] = rows('document-confirm-rounds.jsonl');
    expect(round).toMatchObject({ documentId: s.handbook, askedBy: s.owner.id });
    expect(round.contentHash).toMatch(/^[0-9a-f]{64}$/);
    const people = rows('document-confirm-people.jsonl');
    expect(people).toHaveLength(2);
    expect(people.find((p) => p.userId === s.ana.id)?.confirmedHash).toBe(round.contentHash);
    expect(text.get('README.txt')).toContain('document-confirm-people.jsonl');
  });
});
