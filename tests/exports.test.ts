import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import { loggableUrl } from '@robis/api/tracing';
import {
  attendanceExpectations,
  auditEvents,
  cycles,
  documents,
  handoverItems,
  handovers,
  jobs,
  meetingPresence,
  meetings,
  minutes,
  minutesVersions,
  motionBallots,
  motionInterests,
  motions,
  motionTotals,
  motionVotes,
  notifications,
  orgDates,
  quorumRules,
  reimbursementApprovers,
  reimbursementReceipts,
  reimbursementRequests,
  reimbursementSettings,
  reimbursementSteps,
  retroCards,
  retros,
  retroVotes,
  STORAGE_PURGE_JOB,
  seats,
  seatTerms,
  serviceHoursGoals,
  WORKSPACE_EXPORT_JOB,
  workspaceExports,
} from '@robis/database';
import { can, ROLES } from '@robis/shared';
import { localDiskStorage, readZip } from '@robis/storage';
import { and, eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  MEDIA_ROOT,
  request,
  resetDatabase,
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * Workspace exports (C6). Done when: an admin asks, a job builds a zip of
 * everything the workspace owns, and the admin downloads it once through a
 * link that works once and expires; a member cannot; the file holds the
 * rows and no email address or webhook secret; and each step is audited.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const quiet = { error() {} };

async function runJobs() {
  const { db } = await getHarness();
  const storage = localDiskStorage(MEDIA_ROOT);
  await runApiJobs(db, 'test-runner', quiet, {
    [WORKSPACE_EXPORT_JOB]: (payload) => runExportJob(db, storage, payload),
  });
}

async function setUp() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const issue = (
    await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Ship the export' },
    })
  ).json().issue as { id: string };
  await request(`/workspaces/${workspace.id}/issues/${issue.id}/comments`, {
    method: 'POST',
    actor: owner,
    payload: { body: 'Zip it up' },
  });
  const rule = await request(`/workspaces/${workspace.id}/automations`, {
    method: 'POST',
    actor: owner,
    payload: {
      name: 'Hook',
      trigger: 'issue.created',
      conditions: [],
      action: { kind: 'webhook', url: 'https://hooks.example.com/robis' },
    },
  });
  const secret = rule.json().rule.action.secret as string;
  return { owner, workspace, project, issue, secret };
}

const base = (workspaceId: string) => `/workspaces/${workspaceId}/exports`;

describe('a workspace export', () => {
  test('is built by a job and downloaded once, holding the rows and no secrets', async () => {
    const { owner, workspace, secret } = await setUp();
    const asked = await request(base(workspace.id), { method: 'POST', actor: owner });
    expect(asked.statusCode).toBe(202);
    const exportId = asked.json().export.id as string;
    expect(asked.json().export.status).toBe('pending');
    const again = await request(base(workspace.id), { method: 'POST', actor: owner });
    expect(again.statusCode).toBe(409);

    await runJobs();
    const listed = (await request(base(workspace.id), { actor: owner })).json().exports;
    expect(listed[0]).toMatchObject({ id: exportId, status: 'ready' });
    expect(listed[0].bytes).toBeGreaterThan(0);

    const { ownerDb } = await getHarness();
    const told = await ownerDb
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, owner.id), eq(notifications.kind, 'export')));
    expect(told).toHaveLength(1);

    const link = await request(`${base(workspace.id)}/${exportId}/link`, {
      method: 'POST',
      actor: owner,
    });
    expect(link.statusCode).toBe(200);
    const path = (link.json().url as string).replace(/^\/api/, '');
    const got = await request(path, { actor: owner });
    expect(got.statusCode).toBe(200);
    expect(got.headers['content-type']).toBe('application/zip');
    expect(String(got.headers['content-disposition'])).toContain('attachment;');
    expect(got.headers['cache-control']).toBe('no-store');

    const entries = readZip(new Uint8Array(got.rawPayload), 10_000_000);
    const named = new Map(entries.map((e) => [e.name, new TextDecoder().decode(e.data)]));
    const manifest = JSON.parse(named.get('manifest.json')!);
    expect(manifest).toMatchObject({ format: 'robis-export', version: 1 });
    expect(manifest.counts['issues.jsonl']).toBe(1);
    expect(named.get('issues.jsonl')).toContain('Ship the export');
    expect(named.get('comments.jsonl')).toContain('Zip it up');
    expect(named.get('members.jsonl')).toContain(owner.username);
    const everything = [...named.values()].join('\n');
    expect(everything).not.toContain(owner.email);
    expect(everything).not.toContain(secret);
    expect(everything).not.toContain('search_vector');
    // A webhook keeps only its origin: for many services the address is the key.
    expect(named.get('automation-rules.jsonl')).toContain('https://hooks.example.com/…');
    expect(everything).not.toContain('hooks.example.com/robis');

    // Once only, and the file is queued to be purged.
    expect((await request(path, { actor: owner })).statusCode).toBe(404);
    const relink = await request(`${base(workspace.id)}/${exportId}/link`, {
      method: 'POST',
      actor: owner,
    });
    expect(relink.statusCode).toBe(404);
    // One purge for when the keeping window ends, one for after the download.
    expect(await ownerDb.select().from(jobs).where(eq(jobs.kind, STORAGE_PURGE_JOB))).toHaveLength(
      2,
    );
    const trail = await ownerDb
      .select({ eventType: auditEvents.eventType })
      .from(auditEvents)
      .where(eq(auditEvents.entityId, exportId));
    expect(trail.map((e) => e.eventType).sort()).toEqual([
      'workspace.export_downloaded',
      'workspace.export_link',
      'workspace.export_ready',
      'workspace.export_requested',
    ]);
  });

  test('an expired link or a wrong token gets nothing; a member cannot export', async () => {
    const { owner, workspace } = await setUp();
    const exportId = (await request(base(workspace.id), { method: 'POST', actor: owner })).json()
      .export.id as string;
    await runJobs();
    const url = (
      await request(`${base(workspace.id)}/${exportId}/link`, { method: 'POST', actor: owner })
    ).json().url as string;
    const path = url.replace(/^\/api/, '');

    const wrong = path.replace(/[^/]+$/, 'not-the-token');
    expect((await request(wrong, { actor: owner })).statusCode).toBe(404);

    const { ownerDb } = await getHarness();
    await ownerDb
      .update(workspaceExports)
      .set({ linkExpiresAt: new Date(Date.now() - 1000) })
      .where(eq(workspaceExports.id, exportId));
    expect((await request(path, { actor: owner })).statusCode).toBe(404);

    const member = await createActor('Member');
    await addMember(owner, workspace.id, member, 'MEMBER');
    expect((await request(base(workspace.id), { method: 'POST', actor: member })).statusCode).toBe(
      403,
    );
    // Nor download with the owner's link.
    await ownerDb
      .update(workspaceExports)
      .set({ linkExpiresAt: new Date(Date.now() + 60_000) })
      .where(eq(workspaceExports.id, exportId));
    expect((await request(path, { actor: member })).statusCode).toBe(403);
  });

  test('a HEAD or a missing file never spends the link', async () => {
    const { owner, workspace } = await setUp();
    const exportId = (await request(base(workspace.id), { method: 'POST', actor: owner })).json()
      .export.id as string;
    await runJobs();
    const url = (
      await request(`${base(workspace.id)}/${exportId}/link`, { method: 'POST', actor: owner })
    ).json().url as string;
    const path = url.replace(/^\/api/, '');
    const { app } = await getHarness();
    const head = await app.inject({ method: 'HEAD', url: path, headers: { cookie: owner.cookie } });
    expect(head.statusCode).toBe(404);

    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select()
      .from(workspaceExports)
      .where(eq(workspaceExports.id, exportId));
    await localDiskStorage(MEDIA_ROOT).delete(row!.storageKey!);
    expect((await request(path, { actor: owner })).statusCode).toBe(404);
    const [after] = await ownerDb
      .select()
      .from(workspaceExports)
      .where(eq(workspaceExports.id, exportId));
    expect(after).toMatchObject({ status: 'ready' });
    expect(after!.linkHash).not.toBeNull();
  });

  test('an old export shows expired, a dead build shows failed and blocks nothing', async () => {
    const { owner, workspace } = await setUp();
    const exportId = (await request(base(workspace.id), { method: 'POST', actor: owner })).json()
      .export.id as string;
    await runJobs();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(workspaceExports)
      .set({ readyAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) })
      .where(eq(workspaceExports.id, exportId));
    const listed = (await request(base(workspace.id), { actor: owner })).json().exports;
    expect(listed[0].status).toBe('expired');
    const link = await request(`${base(workspace.id)}/${exportId}/link`, {
      method: 'POST',
      actor: owner,
    });
    expect(link.statusCode).toBe(404);

    await ownerDb.insert(workspaceExports).values({
      workspaceId: workspace.id,
      requestedBy: owner.id,
      createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
    });
    const dead = (await request(base(workspace.id), { actor: owner })).json().exports;
    expect(dead.find((e: { status: string }) => e.status === 'failed')?.error).toContain(
      'did not finish',
    );
    expect((await request(base(workspace.id), { method: 'POST', actor: owner })).statusCode).toBe(
      202,
    );
  });

  test('deleting the workspace queues its export files for removal', async () => {
    const { owner, workspace } = await setUp();
    const exportId = (await request(base(workspace.id), { method: 'POST', actor: owner })).json()
      .export.id as string;
    await runJobs();
    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select()
      .from(workspaceExports)
      .where(eq(workspaceExports.id, exportId));
    const removed = await request(`/workspaces/${workspace.id}`, {
      method: 'DELETE',
      actor: owner,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(removed.statusCode).toBeLessThan(300);
    const purges = await ownerDb.select().from(jobs).where(eq(jobs.kind, STORAGE_PURGE_JOB));
    const keys = purges.flatMap(
      (job) => (JSON.parse(String(job.payload)) as { keys: string[] }).keys,
    );
    expect(keys.filter((key) => key === row!.storageKey).length).toBeGreaterThanOrEqual(2);
  });

  test('a download link is kept out of the logs', () => {
    expect(loggableUrl('/workspaces/w1/exports/e1/download/abc123')).toBe(
      '/workspaces/w1/exports/e1/download/[token]',
    );
    expect(loggableUrl('/workspaces/w1/exports')).toBe('/workspaces/w1/exports');
  });
});

/** Ask for an export as `actor`, build it, and read the zip they download. */
async function downloaded(actor: Actor, workspaceId: string) {
  const exportId = (await request(base(workspaceId), { method: 'POST', actor })).json().export
    .id as string;
  await runJobs();
  const url = (
    await request(`${base(workspaceId)}/${exportId}/link`, { method: 'POST', actor })
  ).json().url as string;
  const got = await request(url.replace(/^\/api/, ''), { actor });
  expect(got.statusCode).toBe(200);
  const entries = readZip(new Uint8Array(got.rawPayload), 10_000_000);
  const bytes = new Map(entries.map((e) => [e.name, e.data]));
  const text = new Map(entries.map((e) => [e.name, new TextDecoder().decode(e.data)]));
  const lines = (name: string) =>
    (text.get(name) ?? '')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  return { bytes, text, lines };
}

const RECEIPT_BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
const HASH = 'a'.repeat(64);
const day = (iso: string) => new Date(`${iso}T12:00:00Z`);

/**
 * A student senate: three voting seats, a handover, a yearly date, a
 * meeting with a roll call, a secret ballot, one still being cast and a
 * small voice vote, approved minutes, a retrospective on an open board and
 * one on a private board the exporting admin is not on, and reimbursement
 * requests, one a draft, each with a receipt.
 */
async function senate() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Student Senate');
  await turnOnOrganizationMode(owner, workspace.id);
  const admin = await createActor('Ada Admin');
  const ana = await createActor('Ana');
  const ben = await createActor('Ben');
  await addMember(owner, workspace.id, admin, 'ADMIN');
  await addMember(owner, workspace.id, ana, 'MEMBER');
  await addMember(owner, workspace.id, ben, 'MEMBER');
  const open = await createProject(owner, workspace.id, 'Events');
  const hidden = await createProject(owner, workspace.id, 'Elections committee');
  const privacy = await request(`/workspaces/${workspace.id}/projects/${hidden.id}/privacy`, {
    method: 'PUT',
    actor: owner,
    payload: { private: true, keep: [ana.id] },
  });
  expect(privacy.statusCode).toBe(200);

  const { ownerDb: db } = await getHarness();
  const workspaceId = workspace.id;
  const [treasurer, president, secretary] = await db
    .insert(seats)
    .values(
      ['Treasurer', 'President', 'Secretary'].map((name) => ({
        workspaceId,
        name,
        voting: true,
        duties: `${name} duties`,
      })),
    )
    .returning();
  const terms = await db
    .insert(seatTerms)
    .values(
      [
        [treasurer!, ana],
        [president!, ben],
        [secretary!, owner],
      ].map(([seat, holder]) => ({
        workspaceId,
        seatId: (seat as { id: string }).id,
        userId: (holder as Actor).id,
        startsOn: '2026-01-01',
        endsOn: '2026-12-31',
      })),
    )
    .returning();
  await db.insert(orgDates).values({
    workspaceId,
    name: 'Reregistration',
    ruleKind: 'fixed',
    month: 9,
    day: 1,
    seatId: secretary!.id,
  });
  await db.insert(quorumRules).values({ workspaceId, kind: 'count', value: 3 });
  await db.insert(attendanceExpectations).values({ workspaceId, percent: 60 });

  // Retrospectives: one on the open board, one on the private one.
  const cycleOn = async (projectId: string) =>
    (
      await db
        .insert(cycles)
        .values({
          workspaceId,
          projectId,
          name: 'Spring',
          startsOn: '2026-03-01',
          endsOn: '2026-03-14',
        })
        .returning()
    )[0]!;
  const [shownRetro] = await db
    .insert(retros)
    .values({ workspaceId, projectId: open.id, cycleId: (await cycleOn(open.id)).id })
    .returning();
  const [hiddenRetro] = await db
    .insert(retros)
    .values({ workspaceId, projectId: hidden.id, cycleId: (await cycleOn(hidden.id)).id })
    .returning();
  const [card] = await db
    .insert(retroCards)
    .values([
      {
        workspaceId,
        retroId: shownRetro!.id,
        column: 'went_well',
        body: 'The fair ran on time',
        authorId: ana.id,
      },
      {
        workspaceId,
        retroId: hiddenRetro!.id,
        column: 'went_badly',
        body: 'HIDDEN-CARD',
        authorId: ana.id,
      },
    ])
    .returning();
  await db.insert(retroVotes).values([
    { workspaceId, cardId: card!.id, userId: ben.id },
    { workspaceId, cardId: card!.id, userId: owner.id },
  ]);

  const [handover] = await db
    .insert(handovers)
    .values({
      workspaceId,
      seatId: treasurer!.id,
      fromTermId: terms[0]!.id,
      opensOn: '2026-12-17',
      closesOn: '2027-01-01',
      retroId: hiddenRetro!.id,
    })
    .returning();
  await db.insert(handoverItems).values({
    workspaceId,
    handoverId: handover!.id,
    position: 0,
    label: 'Pass on the bank login',
  });

  // A meeting and its motions, each voted a different way.
  const [meeting] = await db
    .insert(meetings)
    .values({
      workspaceId,
      title: 'January senate',
      startsAt: day('2026-01-15'),
      lastStartsAt: day('2026-01-15'),
      organizerId: owner.id,
    })
    .returning();
  await db
    .insert(meetingPresence)
    .values(
      [ana, ben, owner].map((one) => ({ workspaceId, meetingId: meeting!.id, userId: one.id })),
    );
  const motion = async (
    text: string,
    state: 'adopted' | 'failed' | 'voting',
    method: 'roll_call' | 'secret' | 'voice',
  ) =>
    (
      await db
        .insert(motions)
        .values({
          workspaceId,
          meetingId: meeting!.id,
          text,
          originalText: text,
          state,
          method,
          movedBySeatId: president!.id,
        })
        .returning()
    )[0]!;
  const rollCall = await motion('Fund the spring fair', 'adopted', 'roll_call');
  const secret = await motion('Elect the chair by ballot', 'adopted', 'secret');
  const casting = await motion('Ballot still open', 'voting', 'secret');
  const voice = await motion('Move the meeting', 'failed', 'voice');
  await db.insert(motionVotes).values([
    { workspaceId, motionId: rollCall.id, seatId: treasurer!.id, userId: ana.id, vote: 'yes' },
    { workspaceId, motionId: rollCall.id, seatId: president!.id, userId: ben.id, vote: 'no' },
  ]);
  await db.insert(motionBallots).values(
    [treasurer!, president!, secretary!].map((seat) => ({
      workspaceId,
      motionId: secret.id,
      seatId: seat.id,
    })),
  );
  await db
    .insert(motionBallots)
    .values({ workspaceId, motionId: casting.id, seatId: treasurer!.id });
  await db.insert(motionInterests).values({
    workspaceId,
    motionId: voice.id,
    seatId: secretary!.id,
    userId: owner.id,
    note: 'I run the venue',
  });
  await db.insert(motionTotals).values([
    { workspaceId, motionId: rollCall.id, yes: 1, no: 1, abstain: 0 },
    { workspaceId, motionId: secret.id, yes: 2, no: 1, abstain: 0 },
    { workspaceId, motionId: casting.id, yes: 1, no: 0, abstain: 0 },
    { workspaceId, motionId: voice.id, yes: 1, no: 1, abstain: 0 },
  ]);

  // Approved minutes, in a document of the workspace.
  const [document] = await db
    .insert(documents)
    .values({ workspaceId, title: 'Minutes: January senate', createdBy: owner.id })
    .returning();
  const [approved] = await db
    .insert(minutes)
    .values({
      workspaceId,
      meetingId: meeting!.id,
      documentId: document!.id,
      state: 'approved',
      approvedAt: day('2026-02-15'),
      version: 1,
      contentHash: HASH,
    })
    .returning();
  await db.insert(minutesVersions).values({
    workspaceId,
    minutesId: approved!.id,
    version: 1,
    text: 'The senate funded the spring fair.',
    contentHash: HASH,
    approvedAt: day('2026-02-15'),
  });

  // Reimbursements: one submitted request waiting on the Treasurer, one draft.
  await db.insert(reimbursementSettings).values({ workspaceId, currency: 'GBP' });
  await db.insert(reimbursementApprovers).values([
    { workspaceId, position: 0, seatId: treasurer!.id },
    { workspaceId, position: 1, seatId: president!.id },
  ]);
  const [submitted, draft] = await db
    .insert(reimbursementRequests)
    .values([
      {
        workspaceId,
        requesterId: ben.id,
        purpose: 'Bunting for the fair',
        amountMinor: 1250,
        currency: 'GBP',
        spentOn: '2026-03-02',
        state: 'submitted',
        round: 1,
        step: 0,
        submittedAt: day('2026-03-03'),
      },
      {
        workspaceId,
        requesterId: ana.id,
        purpose: 'DRAFT-PURPOSE',
        amountMinor: 900,
        currency: 'GBP',
        spentOn: '2026-03-04',
      },
    ])
    .returning();
  await db.insert(reimbursementSteps).values([
    {
      workspaceId,
      requestId: submitted!.id,
      round: 1,
      position: 0,
      seatId: treasurer!.id,
      seatName: 'Treasurer',
    },
    {
      workspaceId,
      requestId: submitted!.id,
      round: 1,
      position: 1,
      seatId: president!.id,
      seatName: 'President',
    },
  ]);
  const storage = localDiskStorage(MEDIA_ROOT);
  const receiptKey = `receipts/${workspaceId}/${crypto.randomUUID()}.png`;
  const draftKey = `receipts/${workspaceId}/${crypto.randomUUID()}.png`;
  await storage.put(receiptKey, RECEIPT_BYTES, 'image/png');
  await storage.put(draftKey, RECEIPT_BYTES, 'image/png');
  const [receipt] = await db
    .insert(reimbursementReceipts)
    .values([
      {
        workspaceId,
        requestId: submitted!.id,
        uploaderId: ben.id,
        storageKey: receiptKey,
        contentType: 'image/png',
        bytes: RECEIPT_BYTES.byteLength,
        width: 1,
        height: 1,
      },
      {
        workspaceId,
        requestId: draft!.id,
        uploaderId: ana.id,
        storageKey: draftKey,
        contentType: 'image/png',
        bytes: RECEIPT_BYTES.byteLength,
        width: 1,
        height: 1,
      },
    ])
    .returning();

  return {
    owner,
    admin,
    ana,
    workspaceId,
    seatIds: { treasurer: treasurer!.id, president: president!.id, secretary: secretary!.id },
    motionIds: { rollCall: rollCall.id, secret: secret.id, casting: casting.id, voice: voice.id },
    retroIds: { shown: shownRetro!.id, hidden: hiddenRetro!.id },
    handoverId: handover!.id,
    cardId: card!.id,
    requestIds: { submitted: submitted!.id, draft: draft!.id },
    receipt: { id: receipt!.id, key: receiptKey },
    draftKey,
  };
}

describe('a member organization’s export', () => {
  test('takes its seats, handovers, dates, motions, minutes, retrospectives and reimbursements', async () => {
    const s = await senate();
    const zip = await downloaded(s.admin, s.workspaceId);

    expect(
      zip
        .lines('seats.jsonl')
        .map((row) => row.name)
        .sort(),
    ).toEqual(['President', 'Secretary', 'Treasurer']);
    expect(zip.lines('seat-terms.jsonl')).toHaveLength(3);
    expect(zip.lines('org-dates.jsonl')).toMatchObject([
      { name: 'Reregistration', seatId: s.seatIds.secretary },
    ]);
    expect(zip.lines('quorum-rules.jsonl')).toMatchObject([{ kind: 'count', value: 3 }]);
    expect(zip.lines('attendance-expectations.jsonl')).toMatchObject([{ percent: 60 }]);
    expect(zip.lines('meeting-presence.jsonl')).toHaveLength(3);
    expect(zip.lines('handover-items.jsonl')).toMatchObject([{ label: 'Pass on the bank login' }]);
    // Its look back is on a private board the admin is not on: the link goes, the handover stays.
    expect(zip.lines('handovers.jsonl')).toMatchObject([{ id: s.handoverId, retroId: null }]);

    expect(zip.lines('motions.jsonl')).toHaveLength(4);
    expect(
      zip
        .lines('motion-votes.jsonl')
        .map((row) => row.vote)
        .sort(),
    ).toEqual(['no', 'yes']);
    // Interests declared on motions, with their notes, as every reader of the meeting sees them.
    expect(zip.lines('motion-interests.jsonl')).toMatchObject([
      { seatId: s.seatIds.secretary, note: 'I run the venue' },
    ]);
    expect(zip.lines('minutes.jsonl')).toMatchObject([{ state: 'approved', version: 1 }]);
    expect(zip.lines('minutes-versions.jsonl')).toMatchObject([
      { version: 1, text: 'The senate funded the spring fair.' },
    ]);

    expect(zip.lines('retros.jsonl').map((row) => row.id)).toEqual([s.retroIds.shown]);
    expect(zip.text.get('retro-cards.jsonl')).not.toContain('HIDDEN-CARD');

    expect(zip.lines('reimbursement-settings.jsonl')).toMatchObject([{ currency: 'GBP' }]);
    expect(zip.lines('reimbursement-approvers.jsonl')).toHaveLength(2);
    expect(zip.lines('reimbursement-steps.jsonl')).toHaveLength(2);

    const manifest = JSON.parse(zip.text.get('manifest.json')!);
    expect(manifest.counts['motions.jsonl']).toBe(4);
    expect(manifest.missingFiles).toEqual([]);
    expect(zip.text.get('README.txt')).toContain('reimbursement-receipts');
  });

  test('minutes on a private board or in a draft leave nothing, nor a motion’s correction of them', async () => {
    const s = await senate();
    const { db } = await getHarness();
    const [hiddenRetro] = await db
      .select({ projectId: retros.projectId })
      .from(retros)
      .where(eq(retros.id, s.retroIds.hidden));
    const meetingFor = async (title: string) =>
      (
        await db
          .insert(meetings)
          .values({
            workspaceId: s.workspaceId,
            title,
            startsAt: day('2026-03-15'),
            lastStartsAt: day('2026-03-15'),
            organizerId: s.owner.id,
          })
          .returning()
      )[0]!;
    const minutesIn = async (title: string, place: { projectId?: string; draft?: boolean }) => {
      const meeting = await meetingFor(title);
      const [document] = await db
        .insert(documents)
        .values({ workspaceId: s.workspaceId, title, createdBy: s.owner.id, ...place })
        .returning();
      const [row] = await db
        .insert(minutes)
        .values({ workspaceId: s.workspaceId, meetingId: meeting.id, documentId: document!.id })
        .returning();
      return { meeting, minutesId: row!.id };
    };
    const onHidden = await minutesIn('Elections committee minutes', {
      projectId: hiddenRetro!.projectId!,
    });
    const inDraft = await minutesIn('Draft minutes', { draft: true });
    await db.insert(motions).values({
      workspaceId: s.workspaceId,
      meetingId: onHidden.meeting.id,
      text: 'Correct the committee minutes',
      originalText: 'Correct the committee minutes',
      state: 'debating',
      movedBySeatId: s.seatIds.president,
      minutesId: onHidden.minutesId,
      minutesAction: 'correct',
      minutesText: 'SECRET-CORRECTION',
      minutesTextHash: HASH,
    });

    const zip = await downloaded(s.admin, s.workspaceId);
    const listed = zip.lines('minutes.jsonl').map((row) => row.id);
    expect(listed).not.toContain(onHidden.minutesId);
    expect(listed).not.toContain(inDraft.minutesId);
    expect([...zip.text.values()].join('\n')).not.toContain('SECRET-CORRECTION');
    expect(
      zip.lines('motions.jsonl').find((row) => row.text === 'Correct the committee minutes'),
    ).toMatchObject({
      minutesId: null,
      minutesAction: null,
      minutesText: null,
      minutesTextHash: null,
    });
  });

  test('a secret ballot leaves no seat by seat record, and totals go only where members see them', async () => {
    const s = await senate();
    const zip = await downloaded(s.admin, s.workspaceId);
    expect(zip.text.has('motion-ballots.jsonl')).toBe(false);
    // Settled: the roll call always, the secret ballot with three votes. Still
    // being cast, or a voice vote of two, says nothing.
    expect(
      zip
        .lines('motion-totals.jsonl')
        .map((row) => row.motionId)
        .sort(),
    ).toEqual([s.motionIds.rollCall, s.motionIds.secret].sort());
    // Only roll call votes, which every reader of the meeting sees by seat.
    expect(new Set(zip.lines('motion-votes.jsonl').map((row) => row.motionId))).toEqual(
      new Set([s.motionIds.rollCall]),
    );
  });

  test('a retrospective card keeps its writer and how many +1s, never who gave them', async () => {
    const s = await senate();
    const zip = await downloaded(s.admin, s.workspaceId);
    const [card] = zip.lines('retro-cards.jsonl');
    expect(card).toMatchObject({ id: s.cardId, votes: 2, body: 'The fair ran on time' });
    expect(card!.authorId).toBeString();
    expect(zip.text.has('retro-votes.jsonl')).toBe(false);
  });

  test('receipts travel as files without their storage keys, and drafts stay with their requester', async () => {
    const s = await senate();
    const zip = await downloaded(s.admin, s.workspaceId);
    const path = `files/reimbursement-receipts/${s.receipt.id}.png`;
    expect(zip.lines('reimbursement-requests.jsonl').map((row) => row.id)).toEqual([
      s.requestIds.submitted,
    ]);
    const receipts = zip.lines('reimbursement-receipts.jsonl');
    expect(receipts).toHaveLength(1);
    expect(receipts[0]).toMatchObject({ id: s.receipt.id, file: path });
    expect(receipts[0]).not.toHaveProperty('storageKey');
    expect(zip.bytes.get(path)).toEqual(RECEIPT_BYTES);
    const everything = [...zip.text.values()].join('\n');
    expect(everything).not.toContain(s.receipt.key);
    expect(everything).not.toContain(s.draftKey);
    expect(everything).not.toContain('DRAFT-PURPOSE');
    expect(
      [...zip.bytes.keys()].filter((name) => name.startsWith('files/reimbursement-receipts/')),
    ).toEqual([path]);
  });

  test('takes the dues record: every period, archived too, and every mark with its note', async () => {
    const s = await senate();
    const ws = `/workspaces/${s.workspaceId}`;
    const period = async (name: string) => {
      const made = await request(`${ws}/dues`, {
        method: 'POST',
        actor: s.admin,
        payload: { name, amountMinor: 1500, currency: 'GBP', dueOn: '2026-10-31' },
      });
      expect(made.statusCode).toBe(201);
      return made.json().period.id as string;
    };
    const autumn = await period('Autumn dues');
    const spring = await period('Spring dues');
    const marked = async (memberId: string, payload: unknown) =>
      (
        await request(`${ws}/dues/${autumn}/marks/${memberId}`, {
          method: 'PUT',
          actor: s.admin,
          payload,
        })
      ).statusCode;
    expect(await marked(s.owner.id, { status: 'paid', note: 'Bank transfer' })).toBe(200);
    expect(await marked(s.admin.id, { status: 'waived' })).toBe(200);
    await request(`${ws}/dues/${spring}/archive`, { method: 'POST', actor: s.admin });

    const zip = await downloaded(s.admin, s.workspaceId);
    expect(
      zip
        .lines('dues-periods.jsonl')
        .map((row) => row.name)
        .sort(),
    ).toEqual(['Autumn dues', 'Spring dues']);
    const marks = zip.lines('dues-marks.jsonl');
    expect(marks).toHaveLength(2);
    expect(marks).toContainEqual(
      expect.objectContaining({ memberId: s.owner.id, status: 'paid', note: 'Bank transfer' }),
    );
    expect(zip.text.get('README.txt')).toContain('dues');
  });

  test('takes every service hours entry, waiting, approved or declined, with who decided it', async () => {
    const s = await senate();
    const ws = `/workspaces/${s.workspaceId}`;
    const log = async (actor: Actor, what: string) => {
      const made = await request(`${ws}/service-hours`, {
        method: 'POST',
        actor,
        payload: { servedOn: '2026-10-03', hours: 1.5, what, note: 'Brought gloves' },
      });
      expect(made.statusCode).toBe(201);
      return made.json().entry.id as string;
    };
    await log(s.ana, 'Park clean-up');
    const declined = await log(s.ana, 'Bake sale');
    await log(s.owner, 'Food bank shift');
    const said = await request(`${ws}/service-hours/${declined}/decline`, {
      method: 'POST',
      actor: s.admin,
      payload: { reason: 'Not service' },
    });
    expect(said.statusCode).toBe(200);

    const zip = await downloaded(s.admin, s.workspaceId);
    const entries = zip.lines('service-hours.jsonl');
    expect(entries.map((row) => [row.what, row.status, row.quarters]).sort()).toEqual([
      ['Bake sale', 'declined', 6],
      ['Food bank shift', 'approved', 6],
      ['Park clean-up', 'pending', 6],
    ]);
    expect(entries).toContainEqual(
      expect.objectContaining({
        memberId: s.ana.id,
        decidedBy: s.admin.id,
        declineReason: 'Not service',
        note: 'Brought gloves',
      }),
    );
    expect(zip.text.get('README.txt')).toContain('service-hours.jsonl');
  });

  test('takes the service hours goal, and no other workspace’s', async () => {
    const s = await senate();
    const ws = `/workspaces/${s.workspaceId}`;
    const set = await request(`${ws}/service-hours-goal`, {
      method: 'PUT',
      actor: s.admin,
      payload: { hours: 20 },
    });
    expect(set.statusCode).toBe(200);
    const elsewhere = await createWorkspace(s.owner, 'Chess Club');
    const { ownerDb } = await getHarness();
    await ownerDb.insert(serviceHoursGoals).values({ workspaceId: elsewhere.id, hours: 40 });

    const zip = await downloaded(s.admin, s.workspaceId);
    expect(zip.lines('service-hours-goals.jsonl')).toEqual([
      expect.objectContaining({ workspaceId: s.workspaceId, hours: 20, updatedBy: s.admin.id }),
    ]);
    expect(zip.text.get('README.txt')).toContain('service-hours-goals.jsonl');
  });

  test('takes every sign-up sheet, its shifts, and who signed up or waits, with any credit', async () => {
    const s = await senate();
    const ws = `/workspaces/${s.workspaceId}`;
    const made = await request(`${ws}/signup-sheets`, {
      method: 'POST',
      actor: s.admin,
      payload: {
        title: 'Park clean-up',
        heldOn: '2999-06-01',
        shifts: [{ label: 'Litter pick', startsAt: '10:00', endsAt: '12:00', spots: 1, hours: 2 }],
      },
    });
    expect(made.statusCode).toBe(201);
    const sheet = made.json().sheet as { id: string; shifts: { id: string }[] };
    const signup = `${ws}/signup-sheets/${sheet.id}/shifts/${sheet.shifts[0]!.id}/signup`;
    for (const actor of [s.ana, s.owner]) {
      expect((await request(signup, { method: 'POST', actor })).statusCode).toBe(200);
    }

    const zip = await downloaded(s.admin, s.workspaceId);
    expect(zip.lines('signup-sheets.jsonl')).toEqual([
      expect.objectContaining({ id: sheet.id, title: 'Park clean-up', heldOn: '2999-06-01' }),
    ]);
    expect(zip.lines('signup-shifts.jsonl')).toEqual([
      expect.objectContaining({ label: 'Litter pick', startsMinute: 600, endsMinute: 720 }),
    ]);
    const entries = zip.lines('signup-entries.jsonl');
    expect(entries.map((row) => [row.memberId, row.waitlisted, row.creditedAt]).sort()).toEqual(
      [
        [s.ana.id, false, null],
        [s.owner.id, true, null],
      ].sort(),
    );
    expect(zip.text.get('README.txt')).toContain('signup-entries.jsonl');
  });

  test('takes every term budget, in the workspace’s reimbursement currency, and its lines', async () => {
    const s = await senate();
    const ws = `/workspaces/${s.workspaceId}`;
    const made = await request(`${ws}/budgets`, {
      method: 'POST',
      actor: s.admin,
      payload: {
        name: 'Spring 2999',
        startsOn: '2999-01-01',
        endsOn: '2999-06-30',
        lines: [
          { name: 'Room hire', kind: 'spending', plannedMinor: 50_000 },
          { name: 'Dues', kind: 'income', plannedMinor: 80_000 },
        ],
      },
    });
    expect(made.statusCode).toBe(201);
    const budget = made.json().budget as { id: string; lines: { id: string }[] };

    const zip = await downloaded(s.admin, s.workspaceId);
    expect(zip.lines('budgets.jsonl')).toEqual([
      expect.objectContaining({ id: budget.id, name: 'Spring 2999', currency: 'GBP' }),
    ]);
    expect(
      zip.lines('budget-lines.jsonl').map((row) => [row.name, row.kind, row.plannedMinor]),
    ).toEqual(
      expect.arrayContaining([
        ['Room hire', 'spending', 50_000],
        ['Dues', 'income', 80_000],
      ]),
    );
    expect(zip.text.get('README.txt')).toContain('budget-lines.jsonl');
  });

  test('whoever may export may already read every submitted reimbursement request', () => {
    for (const role of ROLES) {
      if (can(role, 'workspace:export')) expect(can(role, 'reimbursement:manage')).toBe(true);
    }
  });
});
