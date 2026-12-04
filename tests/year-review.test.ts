import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { comments } from '@robis/database';
import { pictureLines } from '@robis/web/features/year-review/year-picture.ts';
import {
  inReviewSeason,
  reviewYear,
  slidesFor,
  type YearCounts,
  yearStats,
  yearTitle,
} from '@robis/web/features/year-review/year-review-model.ts';
import { eq } from 'drizzle-orm';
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
 * The year in review: your own year here, counted from what is already
 * kept, on your calendar, and only ever yours.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const thisYear = new Date().getUTCFullYear();

function counts(fields: Partial<YearCounts> = {}): YearCounts {
  return {
    year: 2026,
    days: [],
    finished: 0,
    opened: 0,
    comments: 0,
    messages: 0,
    documents: 0,
    posts: 0,
    projects: [],
    ...fields,
  };
}

describe('the year worked out from its days', () => {
  test('active days, total, longest run and the busiest day, month and weekday', () => {
    const days = [
      { day: '2026-03-02', count: 2 }, // a Monday
      { day: '2026-03-03', count: 9 },
      { day: '2026-03-04', count: 1 },
      { day: '2026-07-10', count: 3 }, // a Friday
      { day: '2025-12-31', count: 50 }, // last year: not counted
    ];
    const stats = yearStats(days, 2026);
    expect(stats.activeDays).toBe(4);
    expect(stats.total).toBe(15);
    expect(stats.longestRun).toBe(3);
    expect(stats.busiestDay).toEqual({ day: '2026-03-03', count: 9 });
    expect(stats.busiestMonth).toBe(2);
    expect(stats.months[6]).toBe(3);
    expect(stats.busiestWeekday).toBe(1); // Tuesday
    expect(stats.weekdays[4]).toBe(3);
  });

  test('a year with nothing in it has no busiest anything', () => {
    const stats = yearStats([], 2026);
    expect(stats).toMatchObject({
      activeDays: 0,
      total: 0,
      longestRun: 0,
      busiestDay: null,
      busiestMonth: null,
      busiestWeekday: null,
    });
  });

  test('a tie goes to the earlier month', () => {
    const stats = yearStats(
      [
        { day: '2026-05-01', count: 4 },
        { day: '2026-02-01', count: 4 },
      ],
      2026,
    );
    expect(stats.busiestMonth).toBe(1);
  });
});

describe('which year to look back on', () => {
  test('this year, except in January: then the year just finished', () => {
    expect(reviewYear(new Date(2026, 11, 3))).toBe(2026);
    expect(reviewYear(new Date(2027, 0, 15))).toBe(2026);
    expect(reviewYear(new Date(2027, 1, 1))).toBe(2027);
  });

  test('the feed offers it in December and January only', () => {
    expect([10, 11, 0, 1].map((month) => inReviewSeason(new Date(2026, month, 10)))).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });
});

describe('the slides', () => {
  test('only slides with something to show, intro first and summary last', () => {
    const data = counts({ days: [{ day: '2026-01-05', count: 1 }], finished: 2 });
    expect(slidesFor(data, yearStats(data.days, 2026))).toEqual([
      'intro',
      'days',
      'issues',
      'rhythm',
      'summary',
    ]);
  });

  test('a quiet year gets one kind slide, no empty numbers', () => {
    const data = counts();
    expect(slidesFor(data, yearStats([], 2026))).toEqual(['intro', 'quiet']);
    expect(yearTitle(yearStats([], 2026), data)).toBe('A quiet year here');
  });

  test('the title follows the shape of the year', () => {
    const month = Array.from({ length: 31 }, (_, i) => ({
      day: `2026-01-${String(i + 1).padStart(2, '0')}`,
      count: 1,
    }));
    expect(yearTitle(yearStats(month, 2026), counts())).toBe('A month without missing a day');
    expect(yearTitle(yearStats([], 2026), counts({ finished: 60 }))).toBe(
      'A year of getting things done',
    );
  });
});

describe('the picture to keep', () => {
  test('numbers only, the empty ones left off', () => {
    const data = counts({ days: [{ day: '2026-02-02', count: 3 }], finished: 1, messages: 12 });
    const lines = pictureLines(data, yearStats(data.days, 2026));
    expect(lines).toEqual(['1 day here', '1 issue finished', '12 messages']);
  });

  test('names nothing: no project, workspace or teammate on it', () => {
    const data = counts({
      days: [{ day: '2026-02-02', count: 3 }],
      finished: 4,
      projects: [{ id: 'p', name: 'Secret launch', finished: 4 }],
    });
    expect(pictureLines(data, yearStats(data.days, 2026)).join(' ')).not.toContain('Secret');
  });
});

describe('GET /workspaces/:id/my-year', () => {
  test('counts your issues finished and opened, comments, messages, documents and projects', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const web = await createProject(owner, workspace.id, 'Web');
    const ws = `/workspaces/${workspace.id}`;
    for (const title of ['One', 'Two']) {
      const done = await request(`${ws}/projects/${web.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title, status: 'DONE', assigneeId: owner.id },
      });
      expect(done.statusCode).toBe(201);
    }
    const open = await request(`${ws}/projects/${web.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Still open' },
    });
    const issue = open.json().issue as { id: string };
    await request(`${ws}/issues/${issue.id}/comments`, {
      method: 'POST',
      actor: owner,
      payload: { body: 'On it' },
    });
    const channel = await request(`${ws}/channels`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'general-chat' },
    });
    await request(`${ws}/channels/${channel.json().channel.id}/messages`, {
      method: 'POST',
      actor: owner,
      payload: { body: 'Morning' },
    });
    await request(`${ws}/documents`, { method: 'POST', actor: owner, payload: { title: 'Spec' } });

    const answer = await request(`${ws}/my-year?tz=UTC`, { actor: owner });
    expect(answer.statusCode).toBe(200);
    const year = answer.json();
    expect(year.year).toBe(thisYear);
    expect(year).toMatchObject({ finished: 2, opened: 3, comments: 1, messages: 1, documents: 1 });
    expect(year.projects).toEqual([{ id: web.id, name: 'Web', finished: 2 }]);
    expect(year.days.length).toBeGreaterThan(0);
  });

  test('only ever your own: a teammate sees their own quiet year, not yours', async () => {
    const owner = await createActor('Owner');
    const teammate = await createActor('Teammate');
    const workspace = await createWorkspace(owner);
    await addMember(owner, workspace.id, teammate, 'MEMBER');
    const web = await createProject(owner, workspace.id, 'Web');
    await request(`/workspaces/${workspace.id}/projects/${web.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Mine', status: 'DONE', assigneeId: owner.id },
    });
    const theirs = (
      await request(`/workspaces/${workspace.id}/my-year?tz=UTC`, { actor: teammate })
    ).json();
    expect(theirs).toMatchObject({ finished: 0, opened: 0, projects: [] });
  });

  test('another year holds nothing from this one', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const web = await createProject(owner, workspace.id, 'Web');
    await request(`/workspaces/${workspace.id}/projects/${web.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'This year', status: 'DONE', assigneeId: owner.id },
    });
    const last = (
      await request(`/workspaces/${workspace.id}/my-year?year=${thisYear - 1}&tz=Asia/Tokyo`, {
        actor: owner,
      })
    ).json();
    expect(last).toMatchObject({ year: thisYear - 1, finished: 0, opened: 0, days: [] });
  });

  test('the year’s edges fall on your own calendar', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const web = await createProject(owner, workspace.id, 'Web');
    const ws = `/workspaces/${workspace.id}`;
    const filed = await request(`${ws}/projects/${web.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Edge' },
    });
    const issue = filed.json().issue as { id: string };
    const said = await request(`${ws}/issues/${issue.id}/comments`, {
      method: 'POST',
      actor: owner,
      payload: { body: 'Happy new year' },
    });
    const commentId = said.json().comment.id as string;
    // 16:30 UTC on New Year's Eve: already 01:30 on New Year's Day in Tokyo.
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(comments)
      .set({ createdAt: new Date(`${thisYear - 1}-12-31T16:30:00Z`) })
      .where(eq(comments.id, commentId));
    const commentsIn = async (year: number, tz: string) =>
      (await request(`${ws}/my-year?year=${year}&tz=${tz}`, { actor: owner })).json()
        .comments as number;
    expect(await commentsIn(thisYear, 'Asia/Tokyo')).toBe(1);
    expect(await commentsIn(thisYear - 1, 'Asia/Tokyo')).toBe(0);
    expect(await commentsIn(thisYear - 1, 'UTC')).toBe(1);
    expect(await commentsIn(thisYear, 'UTC')).toBe(0);
    expect(await commentsIn(thisYear - 1, 'America/Los_Angeles')).toBe(1);
  });

  test('a guest gets their own year too', async () => {
    const owner = await createActor('Owner');
    const guest = await createActor('Guest');
    const workspace = await createWorkspace(owner);
    await addMember(owner, workspace.id, guest, 'GUEST');
    const answer = await request(`/workspaces/${workspace.id}/my-year?tz=UTC`, { actor: guest });
    expect(answer.statusCode).toBe(200);
    expect(answer.json()).toMatchObject({ finished: 0, messages: 0 });
  });

  test('refuses a zone that is not one, and anyone outside the workspace', async () => {
    const owner = await createActor('Owner');
    const stranger = await createActor('Stranger');
    const workspace = await createWorkspace(owner);
    const bad = await request(`/workspaces/${workspace.id}/my-year?tz=Not/AZone`, { actor: owner });
    expect(bad.statusCode).toBe(400);
    const outside = await request(`/workspaces/${workspace.id}/my-year`, { actor: stranger });
    expect(outside.statusCode).toBe(404);
  });
});
