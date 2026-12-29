import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import { proofKeysFrom, signProofText } from '@robis/api/proof-signing';
import { verifyYearbook, type YearbookCrypto } from '@robis/api/yearbook-verify';
import {
  documents,
  meetings,
  minutes,
  minutesVersions,
  publishedProofs,
  WORKSPACE_EXPORT_JOB,
} from '@robis/database';
import { canonicalJson, minutesStatement } from '@robis/shared';
import { localDiskStorage, readZip } from '@robis/storage';
import { joined, say, startWith, turnOnDirect } from './direct-harness.ts';
import {
  type Actor,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  MEDIA_ROOT,
  request,
  resetDatabase,
  TEST_PROOF_SIGNING_KEY,
} from './harness.ts';

/**
 * Yearbooks (X4). Done when: an admin asks, the export job builds a zip of
 * static pages that its own check passes, offline, with the proof key; one
 * file edited makes that check fail; only an admin may ask; and nothing a
 * direct message said, nor a private board the admin is not on, nor an
 * email address, is in any file of it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

/** Written only in a direct message. */
const CANARY = 'yearbookdmcanary';
/** Written only on a private board the owner is not on. */
const HIDDEN = 'hiddenboardsecretplan';
const quiet = { error() {} };
const keys = proofKeysFrom(TEST_PROOF_SIGNING_KEY, '');
const subtle = crypto.subtle as unknown as YearbookCrypto;

async function runJobs() {
  const { db } = await getHarness();
  const storage = localDiskStorage(MEDIA_ROOT);
  await runApiJobs(db, 'test-runner', quiet, {
    [WORKSPACE_EXPORT_JOB]: (payload) =>
      runExportJob(db, storage, payload, { keys, issuer: 'https://robis.test' }),
  });
}

const base = (workspaceId: string) => `/workspaces/${workspaceId}`;

async function post(actor: Actor, path: string, payload: object) {
  const response = await request(path, { method: 'POST', actor, payload });
  expect(response.statusCode).toBeLessThan(300);
  return response.json();
}

/** Approved, signed minutes, as the motion that approves them leaves them. */
async function approvedMinutes(workspaceId: string, organizerId: string) {
  const { ownerDb } = await getHarness();
  const startsAt = new Date('2026-09-01T17:00:00Z');
  const [meeting] = await ownerDb
    .insert(meetings)
    .values({
      workspaceId,
      title: 'September general meeting',
      startsAt,
      lastStartsAt: startsAt,
      organizerId,
    })
    .returning();
  const [doc] = await ownerDb
    .insert(documents)
    .values({
      workspaceId,
      title: 'Minutes',
      createdBy: organizerId,
    } as typeof documents.$inferInsert)
    .returning();
  const text = 'Present: everyone.\nThe budget was agreed.';
  const contentHash = createHash('sha256').update(text, 'utf8').digest('hex');
  const approvedAt = new Date('2026-10-01T18:00:00Z');
  const [row] = await ownerDb
    .insert(minutes)
    .values({
      workspaceId,
      meetingId: meeting!.id,
      documentId: doc!.id,
      state: 'approved',
      approvedAt,
      version: 1,
      contentHash,
    })
    .returning();
  const statement = minutesStatement({
    minutesId: row!.id,
    version: 1,
    contentHash,
    approvedAt: approvedAt.toISOString(),
  });
  await ownerDb.insert(minutesVersions).values({
    workspaceId,
    minutesId: row!.id,
    version: 1,
    text,
    contentHash,
    signature: signProofText(keys.signer!.key, statement),
    keyId: keys.signer!.keyId,
    approvedAt,
  });
}

/** A proof of work page, listed or not. */
async function proofPage(workspaceId: string, person: Actor, listed: boolean) {
  const { ownerDb } = await getHarness();
  const slug = listed ? 'listedpageslug00000000' : 'unlistedpageslug000000';
  const summary = canonicalJson({
    format: 'robis-proof',
    version: 1,
    issuer: 'https://robis.test',
    slug,
    person: { name: person.name, username: null },
    workspace: { name: 'Engineering', members: 3 },
    period: { from: '2026-01-01', to: '2026-06-30', timeZone: 'UTC' },
    categories: [{ category: 'finished', count: 4, minutes: null, source: 'audit_trail' }],
    publishedAt: '2026-07-01T00:00:00.000Z',
  });
  await ownerDb.insert(publishedProofs).values({
    workspaceId,
    userId: person.id,
    slug,
    periodFrom: '2026-01-01',
    periodTo: '2026-06-30',
    summary,
    signature: signProofText(keys.signer!.key, summary),
    keyId: keys.signer!.keyId,
    listed,
  });
  return slug;
}

async function setUp() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Robotics Club');
  const ws = base(workspace.id);
  const sam = await joined(owner, workspace.id, 'Sam', 'MEMBER');
  const ana = await joined(owner, workspace.id, 'Ana', 'MEMBER');
  const project = await createProject(owner, workspace.id, 'Build season');
  await post(owner, `${ws}/projects/${project.id}/issues`, { title: 'Wire the arm' });

  // A private board the admin who makes the yearbook is not on.
  const admin = await joined(owner, workspace.id, 'Ada Admin', 'ADMIN');
  const hidden = await createProject(owner, workspace.id, 'Secret board');
  await post(owner, `${ws}/projects/${hidden.id}/issues`, { title: HIDDEN });
  const privacy = await request(`${ws}/projects/${hidden.id}/privacy`, {
    method: 'PUT',
    actor: owner,
    payload: { private: true, keep: [sam.id] },
  });
  expect(privacy.statusCode).toBe(200);

  const { decision } = await post(owner, `${ws}/decisions`, {
    title: 'Use aluminium',
    statement: 'We build the frame from aluminium',
  });
  await post(ana, `${ws}/decisions/${decision.id}/dissent`, {
    kind: 'objection',
    body: 'Steel is cheaper this year',
  });

  await turnOnDirect(owner, workspace.id);
  const conversation = await startWith(sam, workspace.id, ana);
  await say(sam, workspace.id, conversation, `${CANARY} about Wire the arm`);

  await approvedMinutes(workspace.id, owner.id);
  const listedSlug = await proofPage(workspace.id, ana, true);
  const unlistedSlug = await proofPage(workspace.id, sam, false);
  return { owner, admin, sam, ana, workspace, ws, listedSlug, unlistedSlug };
}

/** Ask, build, link, download: the yearbook's files as an admin gets them. */
async function made(owner: Actor, ws: string) {
  const asked = await request(`${ws}/exports/yearbook`, { method: 'POST', actor: owner });
  expect(asked.statusCode).toBe(202);
  expect(asked.json().export).toMatchObject({ kind: 'yearbook', status: 'pending' });
  const id = asked.json().export.id as string;
  await runJobs();
  const listed = (await request(`${ws}/exports`, { actor: owner })).json().exports;
  expect(listed[0]).toMatchObject({ id, kind: 'yearbook', status: 'ready' });
  const link = await request(`${ws}/exports/${id}/link`, { method: 'POST', actor: owner });
  const got = await request((link.json().url as string).replace(/^\/api/, ''), { actor: owner });
  expect(got.statusCode).toBe(200);
  expect(String(got.headers['content-disposition'])).toContain('-yearbook.zip');
  return readZip(new Uint8Array(got.rawPayload), 10_000_000).map((entry) => ({
    path: entry.name,
    bytes: entry.data,
  }));
}

describe('a yearbook', () => {
  test('passes its own check, fails once a file is edited, and holds no direct message', async () => {
    const { owner, admin, sam, ana, ws, listedSlug, unlistedSlug } = await setUp();
    const files = await made(admin, ws);

    const report = await verifyYearbook(files, subtle);
    expect(report).toMatchObject({ outcome: 'passed', signature: 'valid', changed: [] });
    expect(report.keyId).toBe(keys.signer!.keyId);

    const decoder = new TextDecoder();
    const text = (name: string) => decoder.decode(files.find((f) => f.path === name)!.bytes);
    const edited = files.map((file) =>
      file.path === 'boards.html'
        ? {
            ...file,
            bytes: new TextEncoder().encode(
              text('boards.html').replace('Wire the arm', 'Wire the leg'),
            ),
          }
        : file,
    );
    expect(await verifyYearbook(edited, subtle)).toMatchObject({
      outcome: 'failed',
      changed: ['boards.html'],
    });

    // What it holds: the board as it ended, the decision with its dissent,
    // the signed minutes, the listed proof page and everyone's record.
    expect(text('boards.html')).toContain('Wire the arm');
    expect(text('decisions.html')).toContain('Steel is cheaper this year');
    expect(text('decisions.html')).toContain(ana.name);
    expect(text('minutes.html')).toContain('The budget was agreed.');
    expect(text('minutes.html')).toContain(keys.signer!.keyId);
    expect(text('proofs.html')).toContain(ana.name);
    expect(text('contributions.html')).toContain(sam.name);
    expect(text('index.html')).toContain(`by ${admin.name}`);
    expect(text('contributions.html')).toContain('fewer than 10');

    // What it never holds.
    const everything = files
      .map((file) => `${file.path}\n${decoder.decode(file.bytes)}`)
      .join('\n');
    expect(everything).not.toContain(CANARY);
    expect(everything).not.toContain(HIDDEN);
    expect(everything).not.toContain('Secret board');
    expect(everything).not.toContain(unlistedSlug);
    expect(everything).toContain(listedSlug);
    for (const person of [owner, admin, sam, ana]) {
      expect(everything).not.toContain(person.email);
      expect(everything).not.toContain(person.username);
    }
  });

  test('its ready note says it is a yearbook; a data export’s says export', async () => {
    const { admin, ws } = await setUp();
    await made(admin, ws);
    const exportNotes = async () =>
      (
        (await request('/notifications', { actor: admin })).json().notifications as {
          kind: string;
          payload: { exportKind?: string; workspaceName?: string };
        }[]
      ).filter((note) => note.kind === 'export');
    expect((await exportNotes()).map((note) => note.payload)).toEqual([
      { workspaceName: 'Robotics Club', exportKind: 'yearbook' },
    ]);

    const asked = await request(`${ws}/exports`, { method: 'POST', actor: admin });
    expect(asked.statusCode).toBe(202);
    await runJobs();
    expect((await exportNotes()).map((note) => note.payload.exportKind)).toEqual([
      'data',
      'yearbook',
    ]);
  });

  test('only an admin may ask, and one export or yearbook builds at a time', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const member = await joined(owner, workspace.id, 'Member', 'MEMBER');
    const ws = base(workspace.id);
    const refused = await request(`${ws}/exports/yearbook`, { method: 'POST', actor: member });
    expect(refused.statusCode).toBe(403);
    expect(
      (await request(`${ws}/exports/yearbook`, { method: 'POST', actor: owner })).statusCode,
    ).toBe(202);
    const both = await request(`${ws}/exports`, { method: 'POST', actor: owner });
    expect(both.statusCode).toBe(409);
    await runJobs();
    const listed = (await request(`${ws}/exports`, { actor: owner })).json().exports;
    expect(listed.map((row: { kind: string }) => row.kind)).toEqual(['yearbook']);
  });
});
