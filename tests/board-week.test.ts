import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { issues } from '@robis/database';
import { describeIntent, intentFromParts, interpret, LOOKING_INTENTS } from '@robis/shared';
import { weekLine } from '@robis/web/features/sapha/week-answer-model.ts';
import { eq } from 'drizzle-orm';
import {
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Sapha on the week: each board's last seven days, from its own data, with
 * what shipped, what slipped past its day and what is blocked.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 24 * 60 * 60 * 1000;
const day = (offset: number) => new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);

describe('asking', () => {
  test('read from plain requests, for every board or one named, and only looks', () => {
    for (const asked of [
      'how was the week?',
      'Sapha, weekly summary please',
      'what shipped this week',
      'summarise the week',
      'how was the week for the team',
    ]) {
      expect(interpret(asked)).toEqual({ kind: 'week', board: null });
    }
    for (const asked of [
      'how was the week on Web?',
      'weekly recap for Web',
      'what did we ship this week on the Web board',
      'summarize last week in Web',
    ]) {
      expect(interpret(asked)).toEqual({ kind: 'week', board: 'Web' });
    }
    for (const notAWeek of [
      'week 3 planning notes',
      'what happened on Friday',
      'what shipped in the current cycle',
    ]) {
      expect(interpret(notAWeek)).not.toEqual(expect.objectContaining({ kind: 'week' }));
    }
    expect(LOOKING_INTENTS.has('week')).toBe(true);
    expect(describeIntent({ kind: 'week', board: 'Web' })).toBe('How the week went on Web');
    expect(describeIntent({ kind: 'week', board: null })).toBe('How the week went');
  });

  test('from the provider’s parts, a board if named', () => {
    const parts = {
      kind: 'week' as const,
      issueKey: null,
      status: null,
      priority: null,
      person: null,
      title: null,
      board: ' Help desk ',
      when: null,
      query: null,
      place: null,
      template: null,
    };
    expect(intentFromParts(parts, new Date())).toEqual({ kind: 'week', board: 'Help desk' });
  });

  test('one line a board', () => {
    const group = (count: number) => ({ count, issues: [] });
    const board = {
      projectId: '00000000-0000-4000-8000-000000000001',
      projectName: 'Web',
      projectKey: 'WEB',
      shipped: group(4),
      slipped: group(0),
      blocked: group(2),
      filed: 6,
      loggedMinutes: 0,
    };
    expect(weekLine(board)).toBe('4 shipped · 2 blocked · 6 filed');
    expect(weekLine({ ...board, loggedMinutes: 750 })).toBe(
      '4 shipped · 2 blocked · 6 filed · 12h 30m logged',
    );
  });
});

describe('the week', () => {
  test('shipped, slipped past its day and blocked, by board; quiet boards left out', async () => {
    const me = await createActor('Me');
    const workspace = await createWorkspace(me);
    const web = await createProject(me, workspace.id, 'Web');
    await createProject(me, workspace.id, 'Quiet');
    const ws = `/workspaces/${workspace.id}`;
    const { ownerDb } = await getHarness();
    const file = async (title: string, extra: Record<string, unknown> = {}) =>
      (
        await request(`${ws}/projects/${web.id}/issues`, {
          method: 'POST',
          actor: me,
          payload: { title, ...extra },
        })
      ).json().issue as { id: string; key: string };

    const shipped = await file('Fix login');
    await request(`${ws}/issues/${shipped.id}`, {
      method: 'PATCH',
      actor: me,
      payload: { status: 'DONE' },
    });
    const late = await file('Send the invoices', { dueOn: day(-2) });
    // Past its day, but long before this week: not this week's slip.
    await file('Old plan', { dueOn: day(-30) });
    // Due today: not slipped yet.
    await file('Due today', { dueOn: day(0) });
    const held = await file('Ship pricing');
    const blocker = await file('Agree prices');
    await request(`${ws}/issues/${held.id}/blocked-by`, {
      method: 'POST',
      actor: me,
      payload: { blockerId: blocker.id },
    });
    // Filed long ago: not counted as filed this week.
    const old = await file('From last month');
    await ownerDb
      .update(issues)
      .set({ createdAt: new Date(Date.now() - 40 * DAY_MS) })
      .where(eq(issues.id, old.id));

    // Turned away by triage: asked, not filed, so not counted.
    const copy = await file('Please fix login');
    await ownerDb
      .update(issues)
      .set({ status: 'CANCELED', duplicateOfId: shipped.id })
      .where(eq(issues.id, copy.id));

    // Time on the board this week, and some from long before that is not.
    await request(`${ws}/issues/${shipped.id}/time`, {
      method: 'POST',
      actor: me,
      payload: { minutes: 90, spentOn: day(-1) },
    });
    await request(`${ws}/issues/${shipped.id}/time`, {
      method: 'POST',
      actor: me,
      payload: { minutes: 30, spentOn: day(-20) },
    });

    const response = await request(`${ws}/week?today=${day(0)}`, { actor: me });
    expect(response.statusCode).toBe(200);
    const { boards } = response.json() as {
      boards: {
        projectName: string;
        shipped: { count: number; issues: { key: string }[] };
        slipped: { count: number; issues: { key: string }[] };
        blocked: { count: number; issues: { key: string }[] };
        filed: number;
        loggedMinutes: number;
      }[];
    };
    expect(boards.map((b) => b.projectName)).toEqual(['Web']);
    const [week] = boards;
    expect(week?.shipped.issues.map((i) => i.key)).toEqual([shipped.key]);
    expect(week?.slipped.issues.map((i) => i.key)).toEqual([late.key]);
    expect(week?.blocked.issues.map((i) => i.key)).toEqual([held.key]);
    expect(week?.filed).toBe(6);
    expect(week?.loggedMinutes).toBe(90);
  });

  test('for members only', async () => {
    const me = await createActor('Me');
    const stranger = await createActor('Stranger');
    const workspace = await createWorkspace(me);
    const response = await request(`/workspaces/${workspace.id}/week`, { actor: stranger });
    expect(response.statusCode).toBe(404);
  });
});
