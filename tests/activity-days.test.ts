import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents } from '@robis/database';
import { activityLevels, yearGrid } from '@robis/web/features/profiles/activity-grid-model.ts';
import { and, eq } from 'drizzle-orm';
import {
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * A profile's year of work, as days with a count each: what the person did
 * here, of the kinds the viewer may read, on the viewer's own calendar.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Day = { day: string; count: number };

describe('days of activity', () => {
  test('a count per day of what they did here, only days with something', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const board = await createProject(owner, workspace.id, 'Web');
    const ws = `/workspaces/${workspace.id}`;
    for (const title of ['One', 'Two', 'Three']) {
      await request(`${ws}/projects/${board.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title },
      });
    }
    const answer = await request(`${ws}/people/${owner.id}/activity-days?tz=UTC`, { actor: owner });
    expect(answer.statusCode).toBe(200);
    const days = answer.json().days as Day[];
    const today = new Date().toISOString().slice(0, 10);
    const todays = days.find((d) => d.day === today);
    expect(todays?.count).toBeGreaterThanOrEqual(3);
    expect(days.every((d) => d.count > 0)).toBe(true);
  });

  test('on the viewer’s calendar: the same moment falls on each zone’s own day', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const board = await createProject(owner, workspace.id, 'Web');
    const ws = `/workspaces/${workspace.id}`;
    await request(`${ws}/projects/${board.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Late' },
    });
    // Audit events are append-only, so the event keeps its real time: the
    // day it falls on is worked out for each calendar and must match.
    const { ownerDb: db } = await getHarness();
    const [event] = await db
      .select({ at: auditEvents.createdAt })
      .from(auditEvents)
      .where(and(eq(auditEvents.workspaceId, workspace.id), eq(auditEvents.actorId, owner.id)));
    const dayIn = (timeZone: string) =>
      new Intl.DateTimeFormat('en-CA', { timeZone }).format(event!.at);
    const inUtc = (
      await request(`${ws}/people/${owner.id}/activity-days?tz=UTC`, { actor: owner })
    ).json().days as Day[];
    const inTokyo = (
      await request(`${ws}/people/${owner.id}/activity-days?tz=Asia/Tokyo`, { actor: owner })
    ).json().days as Day[];
    const inLa = (
      await request(`${ws}/people/${owner.id}/activity-days?tz=America/Los_Angeles`, {
        actor: owner,
      })
    ).json().days as Day[];
    expect(inUtc.map((d) => d.day)).toContain(dayIn('UTC'));
    expect(inTokyo.map((d) => d.day)).toContain(dayIn('Asia/Tokyo'));
    expect(inLa.map((d) => d.day)).toContain(dayIn('America/Los_Angeles'));
    expect(
      (await request(`${ws}/people/${owner.id}/activity-days?tz=Mars/Base`, { actor: owner }))
        .statusCode,
    ).toBe(400);
  });

  test('by the profile’s own rules: a guest sees the work a guest may read; a stranger, not found', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const board = await createProject(owner, workspace.id, 'Web');
    const ws = `/workspaces/${workspace.id}`;
    await request(`${ws}/projects/${board.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Seen by guests too' },
    });
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    const total = async (viewer: typeof owner) =>
      (
        (await request(`${ws}/people/${owner.id}/activity-days?tz=UTC`, { actor: viewer })).json()
          .days as Day[]
      ).reduce((sum, d) => sum + d.count, 0);
    const byOwner = await total(owner);
    expect(byOwner).toBeGreaterThan(0);
    // Guests read issues, so they see the same work here.
    expect(await total(guest)).toBe(byOwner);
    const stranger = await createActor('Stranger');
    expect(
      (await request(`${ws}/people/${owner.id}/activity-days`, { actor: stranger })).statusCode,
    ).toBe(404);
  });
});

describe('the year grid', () => {
  test('53 weeks of 7 days, ending with the week of today, each day with its count', () => {
    const grid = yearGrid([{ day: '2026-12-01', count: 4 }], '2026-12-02');
    expect(grid.weeks).toHaveLength(53);
    expect(grid.weeks.every((week) => week.length === 7)).toBe(true);
    const flat = grid.weeks.flat();
    expect(flat.find((cell) => cell.day === '2026-12-01')?.count).toBe(4);
    // Days after today are left blank, not counted as empty.
    expect(flat.find((cell) => cell.day === '2026-12-03')?.future).toBe(true);
    expect(grid.total).toBe(4);
  });

  test('the longest run of days with something done', () => {
    const grid = yearGrid(
      [
        { day: '2026-11-20', count: 1 },
        { day: '2026-11-21', count: 2 },
        { day: '2026-11-22', count: 1 },
        { day: '2026-11-25', count: 5 },
      ],
      '2026-12-02',
    );
    expect(grid.longestRun).toBe(3);
  });

  test('the run going now: back from today, or from yesterday while today is still empty', () => {
    const days = [
      { day: '2026-11-29', count: 1 },
      { day: '2026-11-30', count: 2 },
      { day: '2026-12-01', count: 1 },
    ];
    // Yesterday was the last day with something: the run still stands today.
    expect(yearGrid(days, '2026-12-02').currentRun).toBe(3);
    // Something today too: it adds to it.
    expect(yearGrid([...days, { day: '2026-12-02', count: 1 }], '2026-12-02').currentRun).toBe(4);
    // A day missed: the run is over.
    expect(yearGrid(days, '2026-12-03').currentRun).toBe(0);
    expect(yearGrid([], '2026-12-03').currentRun).toBe(0);
  });

  test('levels 0 to 4, by share of the busiest day', () => {
    expect(activityLevels([0, 1, 2, 5, 10])).toEqual([0, 1, 1, 2, 4]);
    expect(activityLevels([0, 0])).toEqual([0, 0]);
  });
});

describe('one day of activity', () => {
  test('what they did on a day picked on the year, on the viewer’s calendar; another day is empty', async () => {
    const owner = await createActor('Owner');
    const member = await createActor('Member');
    const workspace = await createWorkspace(owner);
    await addMember(owner, workspace.id, member, 'MEMBER');
    const board = await createProject(owner, workspace.id, 'Web');
    const ws = `/workspaces/${workspace.id}`;
    await request(`${ws}/projects/${board.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Picked out' },
    });
    const { ownerDb: db } = await getHarness();
    const [event] = await db
      .select({ at: auditEvents.createdAt })
      .from(auditEvents)
      .where(and(eq(auditEvents.workspaceId, workspace.id), eq(auditEvents.actorId, owner.id)));
    const tokyoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(event!.at);
    const on = (day: string, tz = 'Asia/Tokyo') =>
      request(`${ws}/people/${owner.id}/activity-on?day=${day}&tz=${tz}`, { actor: member });

    const that = await on(tokyoDay);
    expect(that.statusCode).toBe(200);
    const activity = that.json().activity as { eventType: string; payload: { title?: string } }[];
    expect(
      activity.some((e) => e.eventType === 'issue.created' && e.payload.title === 'Picked out'),
    ).toBe(true);
    expect((await on('2001-01-01')).json().activity).toEqual([]);
  });

  test('refuses a day that is not a day, or a zone that is not a zone; a stranger sees nothing', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const ws = `/workspaces/${workspace.id}`;
    const ask = (query: string, actor = owner) =>
      request(`${ws}/people/${owner.id}/activity-on?${query}`, { actor });
    expect((await ask('day=11-12-2026')).statusCode).toBe(400);
    expect((await ask('day=2026-12-11&tz=Not/AZone')).statusCode).toBe(400);
    const stranger = await createActor('Stranger');
    expect((await ask('day=2026-12-11', stranger)).statusCode).toBe(404);
  });
});
