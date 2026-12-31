import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import { meetingsOfCommittees } from '@robis/api/meeting-committees';
import { documentText, loadDocument, meetings, WORKSPACE_EXPORT_JOB } from '@robis/database';
import { can } from '@robis/shared';
import { localDiskStorage, readZip } from '@robis/storage';
import { and, eq } from 'drizzle-orm';
import { type Board, board, created, register, remove } from './committees-fixture.ts';
import {
  type Actor,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  MEDIA_ROOT,
  refusal,
  request,
  resetDatabase,
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * Meetings that belong to a board committee (organization mode): whoever
 * may manage a meeting puts it in one committee of its workspace or in
 * none; another workspace's is refused, by the API and by the database.
 * The meetings list names the committee and filters by it, the pack and
 * drafted minutes name it, and each committee on the register shows its
 * next meeting and how many it has held. Removing a committee leaves its
 * meetings, without the link. A workspace export carries each meeting's
 * committee.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type MeetingBody = {
  id: string;
  title: string;
  committeeId: string | null;
  committeeName?: string | null;
};

const schedule = (s: Board, actor: Actor, payload: Record<string, unknown>) =>
  request(`${s.ws}/meetings`, {
    method: 'POST',
    actor,
    payload: { startsAt: new Date(Date.now() + DAY), ...payload },
  });

async function scheduled(s: Board, actor: Actor, payload: Record<string, unknown>) {
  const made = await schedule(s, actor, payload);
  expect(made.statusCode).toBe(201);
  return made.json().meeting as MeetingBody;
}

const edit = (s: Board, actor: Actor, meetingId: string, payload: Record<string, unknown>) =>
  request(`${s.ws}/meetings/${meetingId}`, { method: 'PATCH', actor, payload });

async function listed(s: Board, actor: Actor, query = '') {
  const read = await request(`${s.ws}/meetings${query}`, { actor });
  expect(read.statusCode).toBe(200);
  return read.json().meetings as MeetingBody[];
}

/** Move a meeting's first start (and last start, for a one-off) as the database holds it. */
async function startsAt(meetingId: string, at: Date, lastAt: Date = at) {
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(meetings)
    .set({ startsAt: at, lastStartsAt: lastAt })
    .where(eq(meetings.id, meetingId));
}

async function elsewhere() {
  const owner = await createActor('Elsa Elsewhere');
  const workspace = await createWorkspace(owner, 'Other Trust');
  await turnOnOrganizationMode(owner, workspace.id);
  const made = await request(`/workspaces/${workspace.id}/committees`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Their audit' },
  });
  expect(made.statusCode).toBe(201);
  return { workspace, committeeId: made.json().committee.id as string };
}

describe('a meeting of a committee', () => {
  test('is set when scheduled, changed and cleared by whoever manages it, and the list names it', async () => {
    const s = await board();
    const audit = await created(s, s.owner, { name: 'Audit' });
    const pay = await created(s, s.owner, { name: 'Remuneration' });

    const meeting = await scheduled(s, s.admin, { title: 'Audit review', committeeId: audit.id });
    expect(meeting.committeeId).toBe(audit.id);
    const plain = await scheduled(s, s.admin, { title: 'All hands' });
    expect(plain.committeeId).toBeNull();

    const shown = await listed(s, s.ben);
    expect(shown.map((m) => [m.title, m.committeeId, m.committeeName])).toEqual([
      ['Audit review', audit.id, 'Audit'],
      ['All hands', null, null],
    ]);

    // The organiser, an admin or the owner may change it; another member may not.
    expect((await edit(s, s.ben, meeting.id, { committeeId: pay.id })).statusCode).toBe(403);
    const moved = await edit(s, s.owner, meeting.id, { committeeId: pay.id });
    expect(moved.statusCode).toBe(200);
    expect(moved.json().meeting.committeeId).toBe(pay.id);
    const cleared = await edit(s, s.admin, meeting.id, { committeeId: null });
    expect(cleared.json().meeting.committeeId).toBeNull();

    // A member schedules their own meeting in a committee, as its organiser.
    const anas = await scheduled(s, s.ana, { title: 'Pay catch-up', committeeId: pay.id });
    expect(anas.committeeId).toBe(pay.id);
    expect((await edit(s, s.ana, anas.id, { committeeId: audit.id })).statusCode).toBe(200);
  });

  test('another workspace’s committee, or one not there, is refused with a 400', async () => {
    const s = await board();
    const other = await elsewhere();
    const mine = await scheduled(s, s.owner, { title: 'Board meeting' });

    for (const committeeId of [other.committeeId, crypto.randomUUID()]) {
      const tried = await schedule(s, s.owner, { title: 'Sneaky', committeeId });
      expect(tried.statusCode).toBe(400);
      expect(tried.json().error).toBe('bad_committee');
      const changed = await edit(s, s.owner, mine.id, { committeeId });
      expect(changed.statusCode).toBe(400);
      expect(changed.json().error).toBe('bad_committee');
    }
    expect((await listed(s, s.owner)).map((m) => m.title)).toEqual(['Board meeting']);
    expect((await listed(s, s.owner))[0]?.committeeId).toBeNull();
  });

  test('only members and up choose one, with organization mode on, and guests never see which', async () => {
    const s = await board();
    const audit = await created(s, s.owner, { name: 'Audit' });
    const mine = await scheduled(s, s.owner, { title: 'Audit review', committeeId: audit.id });

    const seen = (await listed(s, s.guest)).find((m) => m.id === mine.id);
    expect(seen).toMatchObject({ committeeId: null, committeeName: null });
    const filtered = await listed(s, s.guest, `?committeeId=${audit.id}`);
    expect(filtered.map((m) => m.committeeName ?? null)).toEqual(filtered.map(() => null));

    if (can('GUEST', 'meeting:create')) {
      const tried = await schedule(s, s.guest, { title: 'Guest’s', committeeId: audit.id });
      expect(tried.json().error).toBe('bad_committee');
    }

    const off = await request(`${s.ws}/organization`, {
      method: 'PUT',
      actor: s.owner,
      payload: { on: false },
    });
    expect(off.statusCode).toBe(200);
    const late = await schedule(s, s.owner, { title: 'Later', committeeId: audit.id });
    expect(late.statusCode).toBe(400);
    expect(late.json().error).toBe('bad_committee');
    // Clearing it still works with the mode off.
    expect((await edit(s, s.owner, mine.id, { committeeId: null })).statusCode).toBe(200);
  });

  test('the database refuses a meeting linked to another workspace’s committee', async () => {
    const s = await board();
    const other = await elsewhere();
    const ours = await created(s, s.owner, { name: 'Audit' });
    const meeting = await scheduled(s, s.owner, { title: 'Board meeting' });
    const { ownerDb } = await getHarness();
    const mine = and(eq(meetings.id, meeting.id), eq(meetings.workspaceId, s.workspace.id));

    const refused = await refusal(
      ownerDb.update(meetings).set({ committeeId: other.committeeId }).where(mine),
    );
    expect(refused).toContain('meetings_committee_id_ws_fk');

    await ownerDb.update(meetings).set({ committeeId: ours.id }).where(mine);
    const [row] = await ownerDb
      .select({ committeeId: meetings.committeeId })
      .from(meetings)
      .where(mine);
    expect(row?.committeeId).toBe(ours.id);
  });

  test('removing a committee leaves its meetings, without the link', async () => {
    const s = await board();
    const audit = await created(s, s.owner, { name: 'Audit' });
    const meeting = await scheduled(s, s.owner, { title: 'Audit review', committeeId: audit.id });

    expect((await remove(s, s.owner, audit.id)).statusCode).toBe(204);
    const [kept] = await listed(s, s.owner);
    expect(kept).toMatchObject({ id: meeting.id, committeeId: null, committeeName: null });
  });

  test('the list filters by committee', async () => {
    const s = await board();
    const audit = await created(s, s.owner, { name: 'Audit' });
    const pay = await created(s, s.owner, { name: 'Remuneration' });
    await scheduled(s, s.owner, { title: 'Audit review', committeeId: audit.id });
    await scheduled(s, s.owner, { title: 'Pay review', committeeId: pay.id });
    const past = await scheduled(s, s.owner, { title: 'Last audit', committeeId: audit.id });
    await scheduled(s, s.owner, { title: 'All hands' });
    await startsAt(past.id, new Date(Date.now() - 10 * DAY));

    const titles = (list: MeetingBody[]) => list.map((m) => m.title);
    expect(titles(await listed(s, s.ben, `?committeeId=${audit.id}`))).toEqual(['Audit review']);
    expect(titles(await listed(s, s.ben, `?scope=past&committeeId=${audit.id}`))).toEqual([
      'Last audit',
    ]);
    expect(titles(await listed(s, s.ben, `?committeeId=${pay.id}`))).toEqual(['Pay review']);
    expect(await listed(s, s.ben, `?committeeId=${crypto.randomUUID()}`)).toEqual([]);
    expect(titles(await listed(s, s.ben))).toHaveLength(3);
    const bad = await request(`${s.ws}/meetings?committeeId=nope`, { actor: s.ben });
    expect(bad.statusCode).toBe(400);
  });
});

describe('the register of committees', () => {
  test('shows each committee’s next meeting and how many it has held', async () => {
    const s = await board();
    const audit = await created(s, s.owner, { name: 'Audit' });
    const pay = await created(s, s.owner, { name: 'Remuneration' });
    const soon = await scheduled(s, s.owner, { title: 'Audit review', committeeId: audit.id });
    const later = await scheduled(s, s.owner, { title: 'Year end', committeeId: audit.id });
    const heldOne = await scheduled(s, s.owner, { title: 'Spring audit', committeeId: audit.id });
    const heldTwo = await scheduled(s, s.owner, { title: 'Winter audit', committeeId: audit.id });
    const off = await scheduled(s, s.owner, { title: 'Called off', committeeId: audit.id });
    const elsewhereOne = await scheduled(s, s.owner, { title: 'Pay round', committeeId: pay.id });
    await startsAt(later.id, new Date(Date.now() + 30 * DAY));
    await startsAt(heldOne.id, new Date(Date.now() - 40 * DAY));
    await startsAt(heldTwo.id, new Date(Date.now() - 20 * DAY));
    await startsAt(off.id, new Date(Date.now() - 5 * DAY));
    const { ownerDb } = await getHarness();
    await ownerDb.update(meetings).set({ canceledAt: new Date() }).where(eq(meetings.id, off.id));
    // The soonest is called off: the next one is the one after.
    const sooner = await scheduled(s, s.owner, {
      title: 'Off too',
      committeeId: pay.id,
      startsAt: new Date(Date.now() + 2 * HOUR),
    });
    const calledOff = await request(`${s.ws}/meetings/${sooner.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(calledOff.statusCode).toBe(204);

    const read = await register(s, s.ben);
    const [auditCard, payCard] = read.committees as unknown as {
      nextMeeting: { id: string; title: string; startsAt: string } | null;
      heldCount: number;
    }[];
    expect(auditCard?.nextMeeting).toMatchObject({ id: soon.id, title: 'Audit review' });
    expect(auditCard?.heldCount).toBe(2);
    expect(payCard?.nextMeeting).toMatchObject({ id: elsewhereOne.id, title: 'Pay round' });
    expect(payCard?.heldCount).toBe(0);

    // A committee with no meetings at all has none to show.
    const quiet = await created(s, s.owner, { name: 'Nominations' });
    expect(quiet).toMatchObject({ nextMeeting: null, heldCount: 0 });
  });

  test('a weekly meeting shows its next week, and counts once', async () => {
    const s = await board();
    const audit = await created(s, s.owner, { name: 'Audit' });
    const weekly = await scheduled(s, s.owner, {
      title: 'Weekly audit',
      committeeId: audit.id,
      repeatCount: 8,
      timeZone: 'UTC',
    });
    const first = new Date(Date.now() - 15 * DAY);
    await startsAt(weekly.id, first, new Date(first.getTime() + 7 * 7 * DAY));

    const [card] = (await register(s, s.ana)).committees as unknown as {
      nextMeeting: { id: string; startsAt: string } | null;
      heldCount: number;
    }[];
    expect(card?.nextMeeting?.id).toBe(weekly.id);
    expect(new Date(card!.nextMeeting!.startsAt).getTime()).toBe(first.getTime() + 21 * DAY);
    expect(card?.heldCount).toBe(1);
  });

  test('a reader who may not read meetings learns of none, and nothing crosses workspaces', async () => {
    const s = await board();
    const audit = await created(s, s.owner, { name: 'Audit' });
    await scheduled(s, s.owner, { title: 'Audit review', committeeId: audit.id });
    const past = await scheduled(s, s.owner, { title: 'Spring audit', committeeId: audit.id });
    await startsAt(past.id, new Date(Date.now() - 3 * DAY));
    const { db } = await getHarness();

    const seen = await meetingsOfCommittees(db, s.workspace.id, [audit.id], {
      seesMeetings: true,
      now: new Date(),
    });
    expect(seen(audit.id).heldCount).toBe(1);
    expect(seen(audit.id).nextMeeting?.title).toBe('Audit review');
    const unseen = await meetingsOfCommittees(db, s.workspace.id, [audit.id], {
      seesMeetings: false,
      now: new Date(),
    });
    expect(unseen(audit.id)).toEqual({ nextMeeting: null, heldCount: 0 });
    // Read in another workspace, the committee's meetings are not there.
    const other = await elsewhere();
    const across = await meetingsOfCommittees(db, other.workspace.id, [audit.id], {
      seesMeetings: true,
      now: new Date(),
    });
    expect(across(audit.id)).toEqual({ nextMeeting: null, heldCount: 0 });
    // A guest reads neither the register nor anything on it.
    expect((await request(`${s.ws}/committees`, { actor: s.guest })).statusCode).toBe(403);
  });
});

describe('the pack and drafted minutes', () => {
  test('name the committee under the title, and say nothing for a meeting of none', async () => {
    const s = await board();
    const audit = await created(s, s.owner, { name: 'Audit and risk' });
    const meeting = await scheduled(s, s.owner, { title: 'Audit review', committeeId: audit.id });
    const plain = await scheduled(s, s.owner, { title: 'All hands' });

    const pack = await request(`${s.ws}/meetings/${meeting.id}/papers`, { actor: s.ben });
    expect(pack.statusCode).toBe(200);
    expect(pack.json().meeting).toMatchObject({
      title: 'Audit review',
      committeeName: 'Audit and risk',
    });
    const plainPack = await request(`${s.ws}/meetings/${plain.id}/papers`, { actor: s.ben });
    expect(plainPack.json().meeting.committeeName).toBeNull();

    const { db } = await getHarness();
    const draft = async (meetingId: string) => {
      const made = await request(`${s.ws}/meetings/${meetingId}/minutes`, {
        method: 'POST',
        actor: s.owner,
      });
      expect(made.statusCode).toBe(201);
      return documentText(await loadDocument(db, made.json().minutes.document.id));
    };
    expect(await draft(meeting.id)).toStartWith(
      '# Minutes: Audit review\n\nCommittee: Audit and risk\n\nDate: ',
    );
    const plainText = await draft(plain.id);
    expect(plainText).toStartWith('# Minutes: All hands\n\nDate: ');
    expect(plainText).not.toContain('Committee:');
  });
});

const quiet = { error() {} };

/** The workspace export's meetings, as `actor` downloads it. */
async function exportedMeetings(actor: Actor, workspaceId: string) {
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
    readme: text.get('README.txt') ?? '',
    meetings: (text.get('meetings.jsonl') ?? '')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { title: string; committeeId: string | null }),
  };
}

describe('a workspace export', () => {
  test('carries each meeting’s committee, and none for a meeting of none', async () => {
    const s = await board();
    const audit = await created(s, s.owner, { name: 'Audit' });
    await scheduled(s, s.owner, { title: 'Audit review', committeeId: audit.id });
    await scheduled(s, s.owner, { title: 'All hands' });

    const zip = await exportedMeetings(s.owner, s.workspace.id);
    const byTitle = new Map(zip.meetings.map((m) => [m.title, m.committeeId]));
    expect(byTitle.get('Audit review')).toBe(audit.id);
    expect(byTitle.get('All hands')).toBeNull();
    expect(zip.readme).toContain('carries its committeeId in meetings.jsonl');
  });
});
