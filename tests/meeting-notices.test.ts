import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, meetings } from '@robis/database';
import { and, asc, eq, like } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
  turnOnOrganizationMode,
} from './harness.ts';

/**
 * Meeting notices on the public record: a meeting's organiser (or an
 * admin) may put its notice on the workspace's public page while the
 * record is on, so the people the organization represents can come or
 * comment. The page shows its title, start and time zone, whether it is
 * online and the agenda as written; never the join link, who is invited,
 * its notes or anything about a meeting nobody published. Taken off at
 * any time; a cancelled one shows as cancelled until it would have
 * started, and a meeting that has ended drops off. Turning the record off
 * takes every notice down, and a new title or agenda takes its own down,
 * so no words go public without a fresh choice; a new time keeps it up.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

/** Each written where the page must never show it. */
const CANARY = {
  unpublishedAgenda: 'zanzibarcanaryunpublishedagenda',
  publishedNotes: 'zanzibarcanarypublishednotes',
  joinLink: 'zanzibarcanaryjoinlink',
  otherWorkspace: 'zanzibarcanaryotherworkspace',
} as const;

/** A name unusual enough that finding it in a response means it is theirs. */
const INVITEE = 'Theodolinda Quist';

type Response = Awaited<ReturnType<typeof request>>;

async function ok<T>(response: Response, status = 200): Promise<T> {
  if (response.statusCode !== status) {
    throw new Error(`Expected ${status}, got ${response.statusCode}: ${response.body}`);
  }
  return (status === 204 ? undefined : response.json()) as T;
}

const call = (
  url: string,
  actor: Actor,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'POST',
  payload?: object,
) => request(url, { method, actor, ...(payload ? { payload } : {}) });

type Notice = {
  title: string;
  startsAt: string;
  durationMinutes: number;
  timeZone: string;
  online: boolean;
  agenda: string | null;
  canceled: boolean;
};
type PublicRecord = { name: string; notices: Notice[]; motions: unknown[] };
type Preview = { motions: number; minutes: number; decisions: number; notices: number };

const HOUR_MS = 3_600_000;

async function schedule(ws: string, organiser: Actor, body: Record<string, unknown>) {
  const made = await ok<{ meeting: { id: string } }>(
    await call(`${ws}/meetings`, organiser, 'POST', {
      startsAt: new Date(Date.now() + 48 * HOUR_MS),
      timeZone: 'Europe/London',
      ...body,
    }),
    201,
  );
  return { id: made.meeting.id, url: `${ws}/meetings/${made.meeting.id}` };
}

/** A student senate with its record on: a chair who organises, an admin, members, a guest. */
async function senate() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner, 'Student Senate');
  await turnOnOrganizationMode(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const chair = await createActor('Chair');
  const member = await createActor('Member');
  const invitee = await createActor(INVITEE);
  const admin = await createActor('Admin');
  const guest = await createActor('Guest');
  const stranger = await createActor('Stranger');
  for (const one of [chair, member, invitee]) await addMember(owner, workspace.id, one, 'MEMBER');
  await addMember(owner, workspace.id, admin, 'ADMIN');
  await addMember(owner, workspace.id, guest, 'GUEST');
  return { owner, workspace, ws, chair, member, invitee, admin, guest, stranger };
}

type Senate = Awaited<ReturnType<typeof senate>>;

const turn = (s: Senate, enabled: boolean) =>
  call(`${s.ws}/public-record`, s.owner, 'PUT', { enabled });

async function turnOn(s: Senate) {
  const { path } = await ok<{ path: string }>(await turn(s, true));
  return path.split('/').at(-1)!;
}

const publish = (url: string, actor: Actor, published = true) =>
  call(`${url}/notice`, actor, 'PUT', { published });

const page = (token: string) => request(`/public/record/${token}`);
const read = async (token: string) => ok<PublicRecord>(await page(token));

async function trail(workspaceId: string) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select({
      eventType: auditEvents.eventType,
      actorId: auditEvents.actorId,
      entityId: auditEvents.entityId,
    })
    .from(auditEvents)
    .where(
      and(eq(auditEvents.workspaceId, workspaceId), like(auditEvents.eventType, 'meeting.notice%')),
    )
    .orderBy(asc(auditEvents.seq));
}

/** Move a meeting's start behind the app's back, as time passing would. */
async function startedAgo(meetingId: string, minutesAgo: number) {
  const { ownerDb } = await getHarness();
  const at = new Date(Date.now() - minutesAgo * 60_000);
  await ownerDb
    .update(meetings)
    .set({ startsAt: at, lastStartsAt: at })
    .where(eq(meetings.id, meetingId));
}

const AGENDA = '1. Apologies\n2. Budget for the spring fair\n<script>alert(1)</script>';

describe('publishing a notice', () => {
  test('shows its title, start, zone, online and agenda as written; never the join link; audited', async () => {
    const s = await senate();
    const token = await turnOn(s);
    const meeting = await schedule(s.ws, s.chair, {
      title: 'Senate, 12 January',
      agenda: AGENDA,
      durationMinutes: 90,
      joinUrl: `https://meet.example.com/${CANARY.joinLink}`,
      attendeeIds: [s.invitee.id],
    });

    const answer = await ok<{ noticePublishedAt: string | null }>(
      await publish(meeting.url, s.chair),
    );
    expect(answer.noticePublishedAt).not.toBeNull();

    const response = await page(token);
    const record = (await response.json()) as PublicRecord;
    expect(record.notices).toEqual([
      {
        title: 'Senate, 12 January',
        startsAt: expect.any(String),
        durationMinutes: 90,
        timeZone: 'Europe/London',
        online: true,
        agenda: AGENDA,
        canceled: false,
      },
    ]);
    expect(response.body).not.toContain(CANARY.joinLink);
    expect(response.body).not.toContain('meet.example.com');
    expect(response.body).not.toContain(meeting.id);
    expect(response.body).not.toContain(INVITEE);

    // Published again: the same time, and nothing more on the trail.
    const again = await ok<{ noticePublishedAt: string }>(await publish(meeting.url, s.chair));
    expect(again.noticePublishedAt).toBe(answer.noticePublishedAt!);
    expect(await trail(s.workspace.id)).toEqual([
      { eventType: 'meeting.notice_published', actorId: s.chair.id, entityId: meeting.id },
    ]);
  });

  test('a meeting without a join link is not called online', async () => {
    const s = await senate();
    const token = await turnOn(s);
    const meeting = await schedule(s.ws, s.chair, { title: 'In the hall' });
    await ok(await publish(meeting.url, s.chair));
    const [notice] = (await read(token)).notices;
    expect(notice).toMatchObject({ title: 'In the hall', online: false, agenda: null });
  });

  test('the members’ list says whether it is published and whether the record is on', async () => {
    const s = await senate();
    const meeting = await schedule(s.ws, s.chair, { title: 'Senate' });
    type List = { publicRecordOn: boolean; meetings: { noticePublishedAt: string | null }[] };
    const before = await ok<List>(await call(`${s.ws}/meetings`, s.member, 'GET'));
    expect(before.publicRecordOn).toBe(false);
    expect(before.meetings[0]!.noticePublishedAt).toBeNull();
    await turnOn(s);
    await ok(await publish(meeting.url, s.chair));
    const after = await ok<List>(await call(`${s.ws}/meetings`, s.member, 'GET'));
    expect(after.publicRecordOn).toBe(true);
    expect(after.meetings[0]!.noticePublishedAt).not.toBeNull();
  });

  test('soonest first, a weekly meeting at its next occurrence', async () => {
    const s = await senate();
    const token = await turnOn(s);
    const later = await schedule(s.ws, s.chair, {
      title: 'Later',
      startsAt: new Date(Date.now() + 96 * HOUR_MS),
    });
    const weekly = await schedule(s.ws, s.chair, { title: 'Weekly', repeatCount: 4 });
    await ok(await publish(later.url, s.chair));
    await ok(await publish(weekly.url, s.chair));
    // The weekly one's first meeting was eight days ago: its next is six days ahead.
    const { ownerDb } = await getHarness();
    const first = new Date(Date.now() - 8 * 24 * HOUR_MS);
    await ownerDb
      .update(meetings)
      .set({ startsAt: first, lastStartsAt: new Date(first.getTime() + 21 * 24 * HOUR_MS) })
      .where(eq(meetings.id, weekly.id));

    const record = await read(token);
    expect(record.notices.map((notice) => notice.title)).toEqual(['Later', 'Weekly']);
    const next = new Date(record.notices[1]!.startsAt).getTime();
    expect(Math.abs(next - (first.getTime() + 14 * 24 * HOUR_MS))).toBeLessThan(2 * HOUR_MS);
  });
});

describe('taking it off', () => {
  test('removes it from the page at once, at any time; audited once', async () => {
    const s = await senate();
    const token = await turnOn(s);
    const meeting = await schedule(s.ws, s.chair, { title: 'Senate' });
    await ok(await publish(meeting.url, s.chair));
    expect((await read(token)).notices).toHaveLength(1);

    expect(await ok<unknown>(await publish(meeting.url, s.chair, false))).toEqual({
      noticePublishedAt: null,
    });
    expect((await read(token)).notices).toEqual([]);
    // Off again changes nothing and records nothing.
    await ok(await publish(meeting.url, s.chair, false));
    expect((await trail(s.workspace.id)).map((row) => row.eventType)).toEqual([
      'meeting.notice_published',
      'meeting.notice_withdrawn',
    ]);
  });

  test('works on a cancelled meeting, and while the record is off', async () => {
    const s = await senate();
    await turnOn(s);
    const meeting = await schedule(s.ws, s.chair, { title: 'Senate' });
    await ok(await publish(meeting.url, s.chair));
    await ok(await call(meeting.url, s.chair, 'DELETE'), 204);
    expect(await ok<unknown>(await publish(meeting.url, s.chair, false))).toEqual({
      noticePublishedAt: null,
    });
    await ok(await turn(s, false));
    expect(await ok<unknown>(await publish(meeting.url, s.chair, false))).toEqual({
      noticePublishedAt: null,
    });
  });
});

describe('when it shows', () => {
  test('the record off hides everything, and nothing new is published while it is off', async () => {
    const s = await senate();
    const token = await turnOn(s);
    const meeting = await schedule(s.ws, s.chair, { title: 'Senate' });
    await ok(await publish(meeting.url, s.chair));
    await ok(await turn(s, false));
    expect((await page(token)).statusCode).toBe(404);

    const other = await schedule(s.ws, s.chair, { title: 'Another' });
    const refused = await publish(other.url, s.chair);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('public_record_off');
  });

  test('a cancelled meeting shows as cancelled until it would have started, then drops', async () => {
    const s = await senate();
    const token = await turnOn(s);
    const meeting = await schedule(s.ws, s.chair, { title: 'Senate', agenda: 'Budget' });
    await ok(await publish(meeting.url, s.chair));
    await ok(await call(meeting.url, s.chair, 'DELETE'), 204);
    expect((await read(token)).notices).toEqual([
      expect.objectContaining({ title: 'Senate', canceled: true }),
    ]);

    await startedAgo(meeting.id, 1);
    expect((await read(token)).notices).toEqual([]);
  });

  test('a cancelled meeting cannot be published', async () => {
    const s = await senate();
    await turnOn(s);
    const meeting = await schedule(s.ws, s.chair, { title: 'Senate' });
    await ok(await call(meeting.url, s.chair, 'DELETE'), 204);
    const refused = await publish(meeting.url, s.chair);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toBe('meeting_canceled');
  });

  test('a meeting under way still shows; one that has ended drops', async () => {
    const s = await senate();
    const token = await turnOn(s);
    const meeting = await schedule(s.ws, s.chair, { title: 'Senate', durationMinutes: 60 });
    await ok(await publish(meeting.url, s.chair));
    await startedAgo(meeting.id, 20);
    expect((await read(token)).notices).toHaveLength(1);
    await startedAgo(meeting.id, 61);
    expect((await read(token)).notices).toEqual([]);
  });

  test('the canary: an unpublished meeting never appears, nor a published one’s notes', async () => {
    const s = await senate();
    const token = await turnOn(s);
    await schedule(s.ws, s.chair, {
      title: 'Closed session',
      agenda: `Discipline: ${CANARY.unpublishedAgenda}`,
    });
    const open = await schedule(s.ws, s.chair, { title: 'Open session' });
    await ok(
      await call(`${open.url}/notes`, s.chair, 'PUT', {
        notes: `Said in the room: ${CANARY.publishedNotes}`,
        basedOn: null,
      }),
    );
    await ok(await publish(open.url, s.chair));

    const response = await page(token);
    expect((response.json() as PublicRecord).notices.map((notice) => notice.title)).toEqual([
      'Open session',
    ]);
    expect(response.body).not.toContain('Closed session');
    for (const word of Object.values(CANARY)) expect(response.body).not.toContain(word);
  });

  test('another workspace’s meetings never appear, and are not found through this one', async () => {
    const s = await senate();
    const token = await turnOn(s);
    const other = await createWorkspace(s.chair, 'Debating Society');
    const otherWs = `/workspaces/${other.id}`;
    const theirs = await schedule(otherWs, s.chair, { title: CANARY.otherWorkspace });
    const { token: otherToken } = await (async () => {
      const { path } = await ok<{ path: string }>(
        await call(`${otherWs}/public-record`, s.chair, 'PUT', { enabled: true }),
      );
      return { token: path.split('/').at(-1)! };
    })();
    await ok(await publish(theirs.url, s.chair));
    expect((await read(otherToken)).notices).toHaveLength(1);

    expect((await page(token)).body).not.toContain(CANARY.otherWorkspace);
    expect((await publish(`${s.ws}/meetings/${theirs.id}`, s.chair)).statusCode).toBe(404);
  });
});

describe('who may publish', () => {
  test('the organiser or an admin; a member or guest is refused, an agent too, a stranger finds nothing', async () => {
    const s = await senate();
    await turnOn(s);
    const meeting = await schedule(s.ws, s.chair, { title: 'Senate' });
    expect((await publish(meeting.url, s.member)).statusCode).toBe(403);
    expect((await publish(meeting.url, s.guest)).statusCode).toBe(403);
    expect((await publish(meeting.url, s.member, false)).statusCode).toBe(403);
    expect((await publish(meeting.url, s.stranger)).statusCode).toBe(404);
    await ok(await publish(meeting.url, s.admin));

    // An agent organising its own meeting still may not speak in public.
    const agent = await ok<{ token: { secret: string } }>(
      await call(`${s.ws}/agents`, s.owner, 'POST', { name: 'Clerk bot', role: 'MEMBER' }),
      201,
    );
    const auth = { authorization: `Bearer ${agent.token.secret}` };
    const made = await request(`${s.ws}/meetings`, {
      method: 'POST',
      headers: auth,
      payload: { title: 'By the bot', startsAt: new Date(Date.now() + 48 * HOUR_MS) },
    });
    const botMeeting = (made.json() as { meeting: { id: string } }).meeting.id;
    const byAgent = await request(`${s.ws}/meetings/${botMeeting}/notice`, {
      method: 'PUT',
      headers: auth,
      payload: { published: true },
    });
    expect(byAgent.statusCode).toBe(403);
  });
});

describe('what turning it on would publish', () => {
  test('the counts include upcoming notices, the same as the page lists', async () => {
    const s = await senate();
    const token = await turnOn(s);
    const first = await schedule(s.ws, s.chair, { title: 'First' });
    const second = await schedule(s.ws, s.chair, { title: 'Second' });
    await schedule(s.ws, s.chair, { title: 'Never published' });
    await ok(await publish(first.url, s.chair));
    await ok(await publish(second.url, s.chair));

    const preview = await ok<Preview>(await call(`${s.ws}/public-record/preview`, s.owner, 'GET'));
    expect(preview).toEqual({ motions: 0, minutes: 0, decisions: 0, notices: 2 });
    expect((await read(token)).notices).toHaveLength(preview.notices);
  });
});

/** An audit event's payload, kept as JSON text. */
const payloadOf = (payload: unknown): unknown =>
  typeof payload === 'string' ? JSON.parse(payload) : payload;

/** Each meeting's notice_published_at, by id, as stored. */
async function stored(workspaceId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ id: meetings.id, at: meetings.noticePublishedAt })
    .from(meetings)
    .where(eq(meetings.workspaceId, workspaceId));
  return new Map(rows.map((row) => [row.id, row.at]));
}

describe('turning the record off', () => {
  test('takes every notice down, audited once with how many; on again publishes none', async () => {
    const s = await senate();
    const first = await turnOn(s);
    const one = await schedule(s.ws, s.chair, { title: 'One' });
    const two = await schedule(s.ws, s.admin, { title: 'Two' });
    await schedule(s.ws, s.chair, { title: 'Never published' });
    await ok(await publish(one.url, s.chair));
    await ok(await publish(two.url, s.admin));

    await ok(await turn(s, false));
    expect([...(await stored(s.workspace.id)).values()]).toEqual([null, null, null]);
    expect((await page(first)).statusCode).toBe(404);
    const { ownerDb } = await getHarness();
    const off = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, s.workspace.id),
          eq(auditEvents.eventType, 'workspace.public_record_off'),
        ),
      );
    expect(off.map((row) => payloadOf(row.payload))).toEqual([{ noticesWithdrawn: 2 }]);

    const preview = await ok<Preview>(await call(`${s.ws}/public-record/preview`, s.owner, 'GET'));
    expect(preview.notices).toBe(0);
    const again = await turnOn(s);
    expect((await read(again)).notices).toEqual([]);
    type List = { meetings: { noticePublishedAt: string | null }[] };
    const list = await ok<List>(await call(`${s.ws}/meetings`, s.chair, 'GET'));
    expect(list.meetings.every((meeting) => meeting.noticePublishedAt === null)).toBe(true);

    // Published again by choice, it is back.
    await ok(await publish(one.url, s.chair));
    expect((await read(again)).notices.map((notice) => notice.title)).toEqual(['One']);
  });

  test('a new address keeps the notices up', async () => {
    const s = await senate();
    await turnOn(s);
    const meeting = await schedule(s.ws, s.chair, { title: 'Senate' });
    await ok(await publish(meeting.url, s.chair));
    const { path } = await ok<{ path: string }>(
      await call(`${s.ws}/public-record/renew`, s.owner, 'POST', {}),
    );
    expect((await read(path.split('/').at(-1)!)).notices).toHaveLength(1);
  });

  test('another workspace’s notices stay up', async () => {
    const s = await senate();
    await turnOn(s);
    const other = await createWorkspace(s.chair, 'Debating Society');
    const otherWs = `/workspaces/${other.id}`;
    const { path } = await ok<{ path: string }>(
      await call(`${otherWs}/public-record`, s.chair, 'PUT', { enabled: true }),
    );
    const theirs = await schedule(otherWs, s.chair, { title: 'Debate' });
    await ok(await publish(theirs.url, s.chair));
    await ok(await turn(s, false));
    expect((await read(path.split('/').at(-1)!)).notices).toHaveLength(1);
  });
});

describe('editing a published meeting', () => {
  const edit = (url: string, actor: Actor, body: object) => call(url, actor, 'PATCH', body);

  test('a new title or agenda takes the notice down, audited as edited; publishing again puts the new words up', async () => {
    const s = await senate();
    const token = await turnOn(s);
    const meeting = await schedule(s.ws, s.chair, { title: 'Senate', agenda: 'Budget' });
    await ok(await publish(meeting.url, s.chair));

    const edited = await ok<{ meeting: { noticePublishedAt: string | null } }>(
      await edit(meeting.url, s.chair, { agenda: 'Budget\nAlso: zanzibarcanaryeditedagenda' }),
    );
    expect(edited.meeting.noticePublishedAt).toBeNull();
    const response = await page(token);
    expect((response.json() as PublicRecord).notices).toEqual([]);
    expect(response.body).not.toContain('zanzibarcanaryeditedagenda');

    await ok(await publish(meeting.url, s.chair));
    expect((await read(token)).notices[0]!.agenda).toContain('zanzibarcanaryeditedagenda');

    await ok(await edit(meeting.url, s.admin, { title: 'Senate, renamed' }));
    expect((await read(token)).notices).toEqual([]);

    const { ownerDb } = await getHarness();
    const withdrawn = await ownerDb
      .select({ payload: auditEvents.payload, actorId: auditEvents.actorId })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, s.workspace.id),
          eq(auditEvents.eventType, 'meeting.notice_withdrawn'),
        ),
      )
      .orderBy(asc(auditEvents.seq));
    expect(withdrawn.map((row) => ({ ...row, payload: payloadOf(row.payload) }))).toEqual([
      { payload: { title: 'Senate', reason: 'edited' }, actorId: s.chair.id },
      { payload: { title: 'Senate, renamed', reason: 'edited' }, actorId: s.admin.id },
    ]);
  });

  test('a new time alone keeps it up, at the new time', async () => {
    const s = await senate();
    const token = await turnOn(s);
    const meeting = await schedule(s.ws, s.chair, { title: 'Senate', agenda: 'Budget' });
    await ok(await publish(meeting.url, s.chair));
    const later = new Date(Date.now() + 72 * HOUR_MS);
    await ok(await edit(meeting.url, s.chair, { startsAt: later, durationMinutes: 45 }));
    // The same words saved again change nothing either.
    await ok(await edit(meeting.url, s.chair, { title: 'Senate', agenda: 'Budget' }));
    const [notice] = (await read(token)).notices;
    expect(notice).toMatchObject({ title: 'Senate', durationMinutes: 45 });
    expect(new Date(notice!.startsAt).getTime()).toBe(later.getTime());
    expect((await trail(s.workspace.id)).map((row) => row.eventType)).toEqual([
      'meeting.notice_published',
    ]);
  });

  test('an unpublished meeting edited records no notice event', async () => {
    const s = await senate();
    await turnOn(s);
    const meeting = await schedule(s.ws, s.chair, { title: 'Senate' });
    await ok(await edit(meeting.url, s.chair, { title: 'Renamed' }));
    expect(await trail(s.workspace.id)).toEqual([]);
  });
});
