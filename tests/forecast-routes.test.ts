import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { issues, projects } from '@robis/database';
import { FORECAST_TRIALS } from '@robis/shared';
import { eq, inArray } from 'drizzle-orm';
import {
  type Actor,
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
 * Forecasts over HTTP: a release's and a cycle's open issues, forecast from
 * how many their boards finished each week. Done when: a board with enough
 * history gets two dates and a chance by the day asked about, the same on
 * every ask; a board with too little gets its counts and no dates; a young
 * board's history starts when it did; anyone who may read issues can ask,
 * and nobody else learns the release or cycle exists.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
const daysFromNow = (days: number) => new Date(Date.now() + days * DAY_MS);
const dayFrom = (days: number) => daysFromNow(days).toISOString().slice(0, 10);

async function setUp(boardAgeWeeks = 20) {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const web = await createProject(owner, workspace.id, 'Web');
  const ws = `/workspaces/${workspace.id}`;
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(projects)
    .set({ createdAt: new Date(Date.now() - boardAgeWeeks * WEEK_MS) })
    .where(eq(projects.id, web.id));
  const file = async (title: string, status = 'TODO') =>
    (
      await request(`${ws}/projects/${web.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title, status },
      })
    ).json().issue as { id: string };
  /** Issues finished on the board, one batch per entry, `weeksAgo` and a day back. */
  const finished = async (weeks: readonly { weeksAgo: number; count: number }[]) => {
    for (const { weeksAgo, count } of weeks) {
      const made = [];
      for (let i = 0; i < count; i++) made.push(await file(`Done ${weeksAgo}.${i}`, 'DONE'));
      await ownerDb
        .update(issues)
        .set({ completedAt: new Date(Date.now() - weeksAgo * WEEK_MS - DAY_MS) })
        .where(
          inArray(
            issues.id,
            made.map((m) => m.id),
          ),
        );
    }
  };
  return { owner, workspace, web, ws, file, finished };
}

/** Two to four a week for twelve weeks: plenty of history. */
const STEADY = Array.from({ length: 12 }, (_, weeksAgo) => ({
  weeksAgo,
  count: 2 + (weeksAgo % 3),
}));

async function releaseWith(
  owner: Actor,
  ws: string,
  file: (title: string) => Promise<{ id: string }>,
  open: number,
  targetOn: string | null,
) {
  const release = (
    await request(`${ws}/releases`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Version 2', targetOn },
    })
  ).json().release as { id: string };
  for (let i = 0; i < open; i++) {
    const issue = await file(`Open ${i}`);
    await request(`${ws}/issues/${issue.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { releaseId: release.id },
    });
  }
  return release;
}

describe('a release forecast', () => {
  test('two dates and a chance by its day, from the board’s weeks, the same every time', async () => {
    const { owner, ws, file, finished } = await setUp();
    await finished(STEADY);
    const release = await releaseWith(owner, ws, file, 6, dayFrom(30));
    const ask = () =>
      request(`${ws}/releases/${release.id}/forecast?timeZone=UTC`, { actor: owner });
    const answer = await ask();
    expect(answer.statusCode).toBe(200);
    const { forecast } = answer.json();
    expect(forecast).toMatchObject({
      today: dayFrom(0),
      remaining: 6,
      state: 'forecast',
      by: dayFrom(30),
      trials: FORECAST_TRIALS,
    });
    expect(forecast.history.throughput).toEqual([4, 3, 2, 4, 3, 2, 4, 3, 2, 4, 3, 2]);
    expect(forecast.history.weeksWithDone).toBe(12);
    expect(forecast.history.boards).toEqual(['Web']);
    // Six at two to four a week: within the next three weeks, never sooner than today.
    expect(forecast.likelyOn >= dayFrom(0)).toBe(true);
    expect(forecast.likelyOn <= forecast.surelyOn).toBe(true);
    expect(forecast.surelyOn <= dayFrom(28)).toBe(true);
    expect(forecast.chance).toBe(1);
    // Asked again: the same runs, so the same answer (only the clock's `since` moves on).
    const again = (await ask()).json().forecast;
    expect({ ...again, history: { ...again.history, since: null } }).toEqual({
      ...forecast,
      history: { ...forecast.history, since: null },
    });
  });

  test('too little history: the count of weeks, no dates', async () => {
    const { owner, ws, file, finished } = await setUp();
    await finished([
      { weeksAgo: 0, count: 2 },
      { weeksAgo: 4, count: 1 },
    ]);
    const release = await releaseWith(owner, ws, file, 3, null);
    const { forecast } = (
      await request(`${ws}/releases/${release.id}/forecast`, { actor: owner })
    ).json();
    expect(forecast).toMatchObject({
      remaining: 3,
      state: 'too_little_history',
      likelyOn: null,
      surelyOn: null,
      chance: null,
      by: null,
    });
    expect(forecast.history.weeksWithDone).toBe(2);
    expect(forecast.history.minWeeks).toBe(3);
  });

  test('a young board’s history starts when it did, not twelve weeks back', async () => {
    const { owner, ws, file, finished } = await setUp(3.5);
    await finished([
      { weeksAgo: 0, count: 1 },
      { weeksAgo: 1, count: 2 },
      { weeksAgo: 2, count: 1 },
    ]);
    const release = await releaseWith(owner, ws, file, 2, null);
    const { forecast } = (
      await request(`${ws}/releases/${release.id}/forecast`, { actor: owner })
    ).json();
    expect(forecast.history.throughput).toEqual([0, 1, 2, 1]);
    expect(forecast.state).toBe('forecast');
    expect(new Date(forecast.history.since).getTime()).toBeLessThan(Date.now() - 3 * WEEK_MS);
  });

  test('nothing open: said so, with no dates', async () => {
    const { owner, ws, file, finished } = await setUp();
    await finished(STEADY);
    const release = await releaseWith(owner, ws, file, 0, dayFrom(5));
    const { forecast } = (
      await request(`${ws}/releases/${release.id}/forecast`, { actor: owner })
    ).json();
    expect(forecast).toMatchObject({ remaining: 0, state: 'nothing_open', likelyOn: null });
    expect(forecast.history.throughput).toEqual([]);
  });
});

describe('a cycle forecast', () => {
  test('the chance its open issues are done by its last day', async () => {
    const { owner, web, ws, file, finished } = await setUp();
    await finished(STEADY);
    const cycle = (
      await request(`${ws}/projects/${web.id}/cycles`, {
        method: 'POST',
        actor: owner,
        payload: { name: 'Now', startsOn: dayFrom(-3), endsOn: dayFrom(10) },
      })
    ).json().cycle as { id: string };
    for (let i = 0; i < 40; i++) {
      const issue = await file(`Open ${i}`);
      await request(`${ws}/issues/${issue.id}`, {
        method: 'PATCH',
        actor: owner,
        payload: { cycleId: cycle.id },
      });
    }
    const { forecast } = (
      await request(`${ws}/cycles/${cycle.id}/forecast?timeZone=UTC`, { actor: owner })
    ).json();
    // Forty open at two to four a week will not be done in eleven days.
    expect(forecast).toMatchObject({ remaining: 40, state: 'forecast', by: dayFrom(10) });
    expect(forecast.chance).toBe(0);
    expect(forecast.likelyOn > dayFrom(10)).toBe(true);
  });
});

describe('who may ask', () => {
  test('a guest reads it; a stranger, or another workspace’s id, finds nothing', async () => {
    const { owner, workspace, ws, file, finished } = await setUp();
    await finished(STEADY);
    const release = await releaseWith(owner, ws, file, 1, null);
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect(
      (await request(`${ws}/releases/${release.id}/forecast`, { actor: guest })).statusCode,
    ).toBe(200);

    const stranger = await createActor('Stranger');
    expect(
      (await request(`${ws}/releases/${release.id}/forecast`, { actor: stranger })).statusCode,
    ).toBe(404);
    const theirs = await createWorkspace(stranger);
    const elsewhere = await request(`/workspaces/${theirs.id}/releases/${release.id}/forecast`, {
      actor: stranger,
    });
    expect(elsewhere.statusCode).toBe(404);
    const notAnId = await request(`/workspaces/${theirs.id}/cycles/not-a-uuid/forecast`, {
      actor: stranger,
    });
    expect(notAnId.statusCode).toBe(404);
    expect((await request(`${ws}/releases/${release.id}/forecast`)).statusCode).toBe(401);
  });

  test('an unknown zone is refused, and asking too often is slowed down', async () => {
    const { owner, ws, file } = await setUp();
    const release = await releaseWith(owner, ws, file, 0, null);
    const bad = await request(`${ws}/releases/${release.id}/forecast?timeZone=Not/AZone`, {
      actor: owner,
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBe('bad_time_zone');
    const codes: number[] = [];
    for (let i = 0; i < 60; i++) {
      codes.push(
        (await request(`${ws}/releases/${release.id}/forecast`, { actor: owner })).statusCode,
      );
    }
    expect(codes.at(-1)).toBe(429);
  });
});
