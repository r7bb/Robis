import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  jobs,
  meetingAttendees,
  notifications,
  PUSH_NOTIFICATION_JOB,
  pushSubscriptions,
  users,
} from '@robis/database';
import { dayIn } from '@robis/shared';
import { notificationHref } from '@robis/web/lib/notification-text.ts';
import { runMeetingSoonScan } from '@robis/worker/meeting-soon';
import { and, eq } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * A heads-up before a meeting starts: about ten minutes before each
 * occurrence, everyone in it hears once, with its join link. Nothing for
 * a meeting called off or moved since, for anyone who left it or the
 * workspace, said no, is away that day or turned the kind off, and
 * nothing late for one already under way when the worker catches up.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const MINUTE = 60_000;
const WEEK = 7 * 24 * 60 * MINUTE;
const JOIN = 'https://meet.example/design-review';

type Notice = {
  id: string;
  kind: string;
  workspaceId: string | null;
  actorName: string | null;
  entityId: string | null;
  payload: {
    meetingId?: string;
    title?: string;
    startsAt?: string;
    endsAt?: string;
    joinUrl?: string;
    overtaken?: 'canceled' | 'moved';
  };
};

const notices = async (actor: Actor) =>
  ((await request('/notifications', { actor })).json().notifications as Notice[]).filter(
    (item) => item.kind === 'meeting_soon',
  );

/** A start on the minute, a few hours ahead: clear of the API's own grace for the past. */
function aheadOnTheMinute(hours = 3): Date {
  return new Date(Math.ceil((Date.now() + hours * 3_600_000) / MINUTE) * MINUTE);
}

async function team() {
  const ana = await createActor('Ana');
  const bo = await createActor('Bo');
  const cy = await createActor('Cy');
  const workspace = await createWorkspace(ana);
  await addMember(ana, workspace.id, bo, 'MEMBER');
  await addMember(ana, workspace.id, cy, 'MEMBER');
  const ws = `/workspaces/${workspace.id}`;
  const schedule = async (body: Record<string, unknown> = {}) => {
    const response = await request(`${ws}/meetings`, {
      method: 'POST',
      actor: ana,
      payload: { title: 'Design review', attendeeIds: [bo.id, cy.id], ...body },
    });
    expect(response.statusCode).toBe(201);
    return response.json().meeting as { id: string };
  };
  return { ana, bo, cy, workspace, ws, schedule };
}

const scan = async (now: Date) => runMeetingSoonScan((await getHarness()).workerDb, now);
const before = (start: Date, minutes: number) => new Date(start.getTime() - minutes * MINUTE);

describe('a heads-up before a meeting starts', () => {
  test('everyone in it hears once, ten minutes before, with its link to join', async () => {
    const { ana, bo, cy, workspace, schedule } = await team();
    const start = aheadOnTheMinute();
    const meeting = await schedule({ startsAt: start.toISOString(), joinUrl: JOIN });

    await scan(before(start, 11));
    expect(await notices(bo)).toEqual([]);

    await scan(before(start, 10));
    await scan(before(start, 9));
    await scan(before(start, 2));
    for (const person of [ana, bo, cy]) {
      const told = await notices(person);
      expect(told).toHaveLength(1);
      expect(told[0]).toMatchObject({
        workspaceId: workspace.id,
        actorName: null,
        entityId: meeting.id,
        payload: {
          meetingId: meeting.id,
          title: 'Design review',
          startsAt: start.toISOString(),
          endsAt: new Date(start.getTime() + 30 * MINUTE).toISOString(),
          joinUrl: JOIN,
        },
      });
      expect(notificationHref(told[0]!)).toBe(
        `/workspaces/${workspace.id}/meetings#meeting-${meeting.id}`,
      );
    }
    // In the moment only: nothing for the day's summary email.
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select({ emailDue: notifications.emailDue })
      .from(notifications)
      .where(eq(notifications.kind, 'meeting_soon'));
    expect(rows.map((row) => row.emailDue)).toEqual([null, null, null]);
  });

  test('a meeting with no link to join carries none', async () => {
    const { bo, schedule } = await team();
    const start = aheadOnTheMinute();
    await schedule({ startsAt: start.toISOString() });
    await scan(before(start, 10));
    const told = await notices(bo);
    expect(told).toHaveLength(1);
    expect(told[0]!.payload.joinUrl).toBeUndefined();
  });

  test('a worker catching up says nothing of a meeting begun more than a minute ago', async () => {
    const { bo, schedule } = await team();
    const start = aheadOnTheMinute();
    await schedule({ startsAt: start.toISOString() });
    await scan(new Date(start.getTime() + 2 * MINUTE));
    expect(await notices(bo)).toEqual([]);
    // Within the minute, late but still worth saying.
    await scan(new Date(start.getTime() + 30_000));
    expect(await notices(bo)).toHaveLength(1);
  });

  test('each week of a repeating meeting is told once, as its own occurrence', async () => {
    const { bo, schedule } = await team();
    const start = aheadOnTheMinute();
    await schedule({ startsAt: start.toISOString(), repeatCount: 3, timeZone: 'UTC' });
    const second = new Date(start.getTime() + WEEK);
    const third = new Date(start.getTime() + 2 * WEEK);

    await scan(before(start, 10));
    await scan(before(second, 10));
    await scan(before(second, 5));
    await scan(before(third, 10));
    // No fourth week.
    await scan(before(new Date(start.getTime() + 3 * WEEK), 10));

    const starts = (await notices(bo)).map((n) => n.payload.startsAt).sort();
    expect(starts).toEqual([start, second, third].map((d) => d.toISOString()));
  });

  test('a meeting called off says nothing', async () => {
    const { ana, bo, ws, schedule } = await team();
    const start = aheadOnTheMinute();
    const meeting = await schedule({ startsAt: start.toISOString() });
    const off = await request(`${ws}/meetings/${meeting.id}`, { method: 'DELETE', actor: ana });
    expect(off.statusCode).toBe(204);
    await scan(before(start, 10));
    expect(await notices(bo)).toEqual([]);
    expect(await notices(ana)).toEqual([]);
  });

  test('a meeting moved is told at its new time, not its old one', async () => {
    const { ana, bo, ws, schedule } = await team();
    const start = aheadOnTheMinute();
    const meeting = await schedule({ startsAt: start.toISOString() });
    const later = new Date(start.getTime() + 60 * MINUTE);
    const moved = await request(`${ws}/meetings/${meeting.id}`, {
      method: 'PATCH',
      actor: ana,
      payload: { startsAt: later.toISOString() },
    });
    expect(moved.statusCode).toBe(200);

    await scan(before(start, 10));
    expect(await notices(bo)).toEqual([]);
    await scan(before(later, 10));
    const told = await notices(bo);
    expect(told).toHaveLength(1);
    expect(told[0]!.payload.startsAt).toBe(later.toISOString());
  });

  test('told, then called off: the heads-up says so and offers no way in', async () => {
    const { ana, bo, ws, schedule } = await team();
    const start = aheadOnTheMinute();
    const meeting = await schedule({ startsAt: start.toISOString(), joinUrl: JOIN });
    await scan(before(start, 10));
    expect((await notices(bo))[0]!.payload.overtaken).toBeUndefined();

    const off = await request(`${ws}/meetings/${meeting.id}`, { method: 'DELETE', actor: ana });
    expect(off.statusCode).toBe(204);
    const [told] = await notices(bo);
    expect(told!.payload.overtaken).toBe('canceled');
    expect(told!.payload.title).toBe('Design review');
  });

  test('told, then moved: the old heads-up says so, and the new time is told afresh', async () => {
    const { ana, bo, ws, schedule } = await team();
    const start = aheadOnTheMinute();
    const meeting = await schedule({ startsAt: start.toISOString() });
    await scan(before(start, 10));

    // Longer at the same start is the same occurrence: the heads-up holds.
    const longer = await request(`${ws}/meetings/${meeting.id}`, {
      method: 'PATCH',
      actor: ana,
      payload: { durationMinutes: 90 },
    });
    expect(longer.statusCode).toBe(200);
    expect((await notices(bo))[0]!.payload.overtaken).toBeUndefined();

    const later = new Date(start.getTime() + 60 * MINUTE);
    const moved = await request(`${ws}/meetings/${meeting.id}`, {
      method: 'PATCH',
      actor: ana,
      payload: { startsAt: later.toISOString() },
    });
    expect(moved.statusCode).toBe(200);
    expect((await notices(bo))[0]!.payload.overtaken).toBe('moved');

    await scan(before(later, 10));
    const told = await notices(bo);
    expect(told).toHaveLength(2);
    const fresh = told.find((item) => item.payload.startsAt === later.toISOString());
    expect(fresh?.payload.overtaken).toBeUndefined();
  });

  test('nobody who left the workspace or the meeting, or said no, hears', async () => {
    const { ana, bo, cy, workspace, ws, schedule } = await team();
    const dee = await createActor('Dee');
    await addMember(ana, workspace.id, dee, 'MEMBER');
    const eve = await createActor('Eve');
    await addMember(ana, workspace.id, eve, 'MEMBER');
    const start = aheadOnTheMinute();
    const meeting = await schedule({
      startsAt: start.toISOString(),
      attendeeIds: [bo.id, cy.id, dee.id, eve.id],
    });

    const removed = await request(`${ws}/members/${bo.id}`, { method: 'DELETE', actor: ana });
    expect(removed.statusCode).toBe(204);
    const { ownerDb } = await getHarness();
    await ownerDb
      .delete(meetingAttendees)
      .where(and(eq(meetingAttendees.meetingId, meeting.id), eq(meetingAttendees.userId, cy.id)));
    const no = await request(`${ws}/meetings/${meeting.id}/response`, {
      method: 'POST',
      actor: dee,
      payload: { response: 'no' },
    });
    expect(no.statusCode).toBe(200);
    const maybe = await request(`${ws}/meetings/${meeting.id}/response`, {
      method: 'POST',
      actor: eve,
      payload: { response: 'maybe' },
    });
    expect(maybe.statusCode).toBe(200);

    await scan(before(start, 10));
    expect(await notices(bo)).toEqual([]);
    expect(await notices(cy)).toEqual([]);
    expect(await notices(dee)).toEqual([]);
    expect(await notices(eve)).toHaveLength(1);
    expect(await notices(ana)).toHaveLength(1);
  });

  test('turned off in every channel, it makes nothing', async () => {
    const { bo, cy, schedule } = await team();
    for (const channel of ['in_app', 'email', 'push']) {
      const set = await request('/me/notification-settings', {
        method: 'PUT',
        actor: bo,
        payload: { kind: 'meeting_soon', channel, enabled: false },
      });
      expect(set.statusCode).toBe(200);
    }
    const start = aheadOnTheMinute();
    await schedule({ startsAt: start.toISOString() });
    await scan(before(start, 10));
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select({ userId: notifications.userId })
      .from(notifications)
      .where(and(eq(notifications.kind, 'meeting_soon'), eq(notifications.userId, bo.id)));
    expect(rows).toEqual([]);
    expect(await notices(cy)).toHaveLength(1);
  });

  test('someone away that day, on their own clock, is not told', async () => {
    const { bo, cy, schedule } = await team();
    const start = aheadOnTheMinute();
    const away = await request('/me/time-off', {
      method: 'PUT',
      actor: bo,
      payload: { days: [dayIn(start, 'UTC')] },
    });
    expect(away.statusCode).toBe(200);
    await schedule({ startsAt: start.toISOString() });
    await scan(before(start, 10));
    expect(await notices(bo)).toEqual([]);
    expect(await notices(cy)).toHaveLength(1);
  });

  test('pushes paused: the notice waits in the inbox and nothing pings a device', async () => {
    const { bo, cy, schedule } = await team();
    const start = aheadOnTheMinute();
    const { ownerDb } = await getHarness();
    await ownerDb.insert(pushSubscriptions).values([
      { userId: bo.id, endpoint: 'https://push.example/bo' },
      { userId: cy.id, endpoint: 'https://push.example/cy' },
    ]);
    await ownerDb
      .update(users)
      .set({ pushPausedUntil: new Date(Date.now() + 24 * 3_600_000) })
      .where(eq(users.id, bo.id));
    await schedule({ startsAt: start.toISOString() });
    await scan(before(start, 10));

    const [boNotice] = await notices(bo);
    const [cyNotice] = await notices(cy);
    expect(boNotice).toBeDefined();
    expect(cyNotice).toBeDefined();
    const pushes = await ownerDb
      .select({ payload: jobs.payload })
      .from(jobs)
      .where(eq(jobs.kind, PUSH_NOTIFICATION_JOB));
    const pushed = pushes.map((job) => JSON.stringify(job.payload));
    expect(pushed.some((text) => text.includes(cyNotice!.id))).toBe(true);
    expect(pushed.some((text) => text.includes(boNotice!.id))).toBe(false);
  });
});
