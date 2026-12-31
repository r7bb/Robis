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
  signupSheets,
  WORKSPACE_EXPORT_JOB,
  workspaces,
} from '@robis/database';
import { canonicalJson, minutesStatement, seatToday } from '@robis/shared';
import { localDiskStorage, readZip } from '@robis/storage';
import { eq } from 'drizzle-orm';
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
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * Yearbooks (X4). Done when: an admin asks, the export job builds a zip of
 * static pages that its own check passes, offline, with the proof key; one
 * file edited makes that check fail; only an admin may ask; and nothing a
 * direct message said, nor a private board the admin is not on, nor an
 * email address, is in any file of it. Its events page lists the sign-up
 * sheets held in its period as totals, naming nobody who signed up.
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
  expect(String(got.headers['content-disposition'])).toContain('-annual-archive.zip');
  return readZip(new Uint8Array(got.rawPayload), 10_000_000).map((entry) => ({
    path: entry.name,
    bytes: entry.data,
  }));
}

const DAY_MS = 86_400_000;
const dayFromToday = (days: number) =>
  new Date(Date.parse(`${seatToday()}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

type Sheet = { id: string; shifts: { id: string; people: { signupId: string | null }[] }[] };

/** A sign-up sheet made for next week, as an owner makes one. */
async function sheetOf(owner: Actor, ws: string, title: string, payload: object) {
  const made = await request(`${ws}/signup-sheets`, {
    method: 'POST',
    actor: owner,
    payload: { title, heldOn: dayFromToday(7), place: null, note: null, ...payload },
  });
  expect(made.statusCode).toBe(201);
  return made.json().sheet as Sheet;
}

async function signUp(ws: string, actor: Actor, sheet: Sheet, index: number) {
  const path = `${ws}/signup-sheets/${sheet.id}/shifts/${sheet.shifts[index]!.id}/signup`;
  expect((await request(path, { method: 'POST', actor })).statusCode).toBe(200);
}

/** Move a sheet's day, as time passing would. */
async function heldOn(sheet: Sheet, day: string) {
  const { ownerDb } = await getHarness();
  await ownerDb.update(signupSheets).set({ heldOn: day }).where(eq(signupSheets.id, sheet.id));
}

/**
 * A club a month old with four sheets: two held in the yearbook's period
 * (one with places taken, a waitlist and hours credited), one held before
 * it and one not yet held.
 */
async function clubWithEvents() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Key Club');
  const ws = base(workspace.id);
  await turnOnOrganizationMode(owner, workspace.id);
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(workspaces)
    .set({ createdAt: new Date(Date.now() - 30 * DAY_MS) })
    .where(eq(workspaces.id, workspace.id));
  const people = [
    await joined(owner, workspace.id, 'Ines Volunteer', 'MEMBER'),
    await joined(owner, workspace.id, 'Theo Volunteer', 'MEMBER'),
    await joined(owner, workspace.id, 'Wren Volunteer', 'MEMBER'),
    await joined(owner, workspace.id, 'Omar Waiting', 'MEMBER'),
  ];
  const [ines, theo, wren, omar] = people as [Actor, Actor, Actor, Actor];

  const food = await sheetOf(owner, ws, 'Food bank morning', {
    place: 'St Mary’s hall',
    shifts: [
      { label: 'Sorting tins', startsAt: '09:00', endsAt: '12:00', spots: 2, hours: 3 },
      { label: 'Clearing up', startsAt: '12:00', endsAt: '13:30', spots: 1, hours: 1.5 },
    ],
  });
  await signUp(ws, ines, food, 0);
  await signUp(ws, theo, food, 0);
  await signUp(ws, wren, food, 1);
  await signUp(ws, omar, food, 1); // Clearing up is full: Omar waits.
  await heldOn(food, dayFromToday(-3));
  // As the owner reads it: with each place's sign-up id, in the order they signed up.
  const read = await request(`${ws}/signup-sheets`, { actor: owner });
  expect(read.statusCode).toBe(200);
  const kept = (read.json().sheets as Sheet[]).find((sheet) => sheet.id === food.id)!;
  const ids = kept.shifts.map((shift) => shift.people.map((person) => person.signupId!));
  const credited = await request(`${ws}/signup-sheets/${food.id}/credit`, {
    method: 'POST',
    actor: owner,
    payload: { signupIds: [ids[0]![0], ids[1]![0]] }, // Ines and Wren showed up.
  });
  expect(credited.statusCode).toBeLessThan(300);

  const oneShift = { shifts: [{ label: 'On the stall', spots: 4, hours: 2 }] };
  const bake = await sheetOf(owner, ws, 'Bake sale', oneShift);
  await heldOn(bake, dayFromToday(-10));
  const park = await sheetOf(owner, ws, 'Park clean-up', oneShift);
  await heldOn(park, dayFromToday(-40));
  await sheetOf(owner, ws, 'Toy drive', oneShift);
  return { owner, people, ws };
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

  test('lists the sign-up events held in its period, as totals naming nobody', async () => {
    const { owner, people, ws } = await clubWithEvents();
    const files = await made(owner, ws);
    expect((await verifyYearbook(files, subtle)).outcome).toBe('passed');

    const decoder = new TextDecoder();
    const text = (name: string) => decoder.decode(files.find((f) => f.path === name)!.bytes);
    const page = text('events.html');
    const rows = [...page.matchAll(/<tbody>([\s\S]*?)<\/tbody>/g)][0]![1]!.split('</tr>');
    // Oldest first: the bake sale ten days ago, then the food bank.
    expect(rows[0]).toContain('Bake sale');
    expect(rows[0]).toContain('0 of 4');
    expect(rows[1]).toContain('Food bank morning');
    expect(rows[1]).toContain('St Mary’s hall');
    expect(rows[1]).toContain('<td>2</td>'); // Two shifts.
    expect(rows[1]).toContain('3 of 3'); // Omar waits: the waitlist holds no place.
    expect(rows[1]).toContain('4.5'); // Ines's 3 hours and Wren's 1.5.
    // Held before the period, or not held yet: not here.
    expect(page).not.toContain('Park clean-up');
    expect(page).not.toContain('Toy drive');
    for (const person of people) expect(page).not.toContain(person.name);
    expect(page).not.toContain('Volunteer');

    const data = JSON.parse(text('yearbook.json')) as { events: { title: string }[] };
    expect(data.events.map((event) => event.title)).toEqual(['Bake sale', 'Food bank morning']);
    expect(JSON.stringify(data.events)).not.toContain('Volunteer');
  });

  test('with no sign-up sheet held, its events page says so', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner, 'Key Club');
    const files = await made(owner, base(workspace.id));
    const page = new TextDecoder().decode(files.find((f) => f.path === 'events.html')!.bytes);
    expect(page).toContain('No sign-up events held in this period.');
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
