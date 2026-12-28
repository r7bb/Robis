import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runAutomationJobs } from '@robis/api/automation-runner';
import { RELAUNCH_DECISIONS } from '@robis/api/demo-decisions';
import { loadDocument } from '@robis/database';
import {
  checklistProgress,
  DEMO_ISSUE_LABELS,
  DEMO_MINE,
  DEMO_WORKSPACE,
  demoDueDays,
  demoMeetingStart,
  demoPastMeetingStart,
  followUpsIn,
  wallOf,
} from '@robis/shared';
import { expectPastMeeting, expectRetro } from './demo-past-checks.ts';
import { closeHarness, createActor, getHarness, request, resetDatabase } from './harness.ts';

/**
 * The demo workspace (C5). Done when: one request makes a workspace marked
 * as a demo, with a board of issues at every stage, a document with words
 * in it, a channel beside #general and a meeting coming up in working
 * hours where the person is; asking again returns the same one; and the
 * workspace list says which is the demo.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

/** The follow-up line of last week's notes that became an issue. */
const PAST_FOLLOW_UP = followUpsIn(DEMO_WORKSPACE.pastMeeting.notes.join('\n')).find(
  (item) => item.line === DEMO_WORKSPACE.pastMeeting.issueLine,
)!.text;

/** Today in London, as the demo below is made there. */
const wallDay = (now: Date) => {
  const wall = wallOf(now, 'Europe/London');
  return `${wall.year}-${String(wall.month).padStart(2, '0')}-${String(wall.day).padStart(2, '0')}`;
};

type Made = {
  workspace: { id: string; demo: boolean; role: string; name: string };
  projectId: string;
};

async function makeDemo(timeZone?: string) {
  const owner = await createActor('Owner');
  const response = await request('/workspaces/demo', {
    method: 'POST',
    actor: owner,
    payload: timeZone ? { timeZone } : {},
  });
  return { owner, response, made: response.json() as Made };
}

describe('the demo workspace', () => {
  test('arrives with issues at every stage, a document, a channel and a meeting', async () => {
    const { owner, response, made } = await makeDemo('Europe/London');
    expect(response.statusCode).toBe(201);
    expect(made.workspace).toMatchObject({ demo: true, role: 'OWNER', name: 'Demo workspace' });
    const base = `/workspaces/${made.workspace.id}`;

    const issues = (
      await request(`${base}/projects/${made.projectId}/issues`, { actor: owner })
    ).json().issues as { title: string; status: string; position: string }[];
    const byBoard = [...issues].sort((a, b) => (a.position < b.position ? -1 : 1));
    // The follow-up made an issue from last week's notes went on top, as new issues do.
    expect(byBoard.map((i) => i.title)).toEqual([
      PAST_FOLLOW_UP,
      ...DEMO_WORKSPACE.issues.map((i) => i.title),
    ]);
    expect(new Set(issues.map((i) => i.status))).toEqual(
      new Set(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']),
    );

    const docs = (await request(`${base}/documents`, { actor: owner })).json().documents as {
      id: string;
      title: string;
    }[];
    expect(docs.map((d) => d.title)).toEqual([DEMO_WORKSPACE.document.title]);
    const { db } = await getHarness();
    const text = (await loadDocument(db, docs[0]!.id)).getText('content').toString();
    expect(text).toBe(DEMO_WORKSPACE.document.body);

    const channels = (await request(`${base}/channels`, { actor: owner })).json().channels as {
      name: string;
    }[];
    expect(channels.map((c) => c.name).sort()).toEqual(['general', 'relaunch']);

    const meetings = (await request(`${base}/meetings`, { actor: owner })).json().meetings as {
      title: string;
      startsAt: string;
      timeZone: string;
    }[];
    expect(meetings).toHaveLength(1);
    expect(meetings[0]!.timeZone).toBe('Europe/London');
    const starts = new Date(meetings[0]!.startsAt);
    expect(starts.getTime()).toBeGreaterThan(Date.now());
    expect(wallOf(starts, 'Europe/London')).toMatchObject({ hour: 10, minute: 0 });
  });

  test('arrives as a team would have it: an update, a blocked issue, a repeat and meeting notes', async () => {
    const { owner, made } = await makeDemo('Europe/London');
    const base = `/workspaces/${made.workspace.id}`;
    const updates = (
      await request(`${base}/projects/${made.projectId}/updates`, { actor: owner })
    ).json();
    expect(updates.updates).toEqual([
      expect.objectContaining({ health: 'at_risk', body: DEMO_WORKSPACE.update.body }),
    ]);

    const blocked = (
      await request(`${base}/projects/${made.projectId}/blocked`, { actor: owner })
    ).json();
    expect(blocked.issueIds).toHaveLength(1);

    const repeats = (
      await request(`${base}/projects/${made.projectId}/repeats`, { actor: owner })
    ).json();
    expect(repeats.repeats).toEqual([
      expect.objectContaining({
        title: DEMO_WORKSPACE.repeat.title,
        cadence: 'weekly',
        timeZone: 'Europe/London',
      }),
    ]);

    const planned = (
      await request(`${base}/projects/${made.projectId}/cycles`, { actor: owner })
    ).json();
    const notDone = DEMO_WORKSPACE.issues.filter((issue) => issue.status !== 'DONE').length;
    const done = DEMO_WORKSPACE.issues.length - notDone;
    expect(planned.cycles).toEqual([
      expect.objectContaining({ name: DEMO_WORKSPACE.cycle.previous.name, total: done, done }),
      expect.objectContaining({ name: DEMO_WORKSPACE.cycle.name, total: notDone, done: 0 }),
    ]);
    // The two weeks just ended, all done: the Feed says well done.
    const cleared = (await request(`${base}/feed/celebrations`, { actor: owner }))
      .json()
      .celebrations.filter((c: { kind: string }) => c.kind === 'cycle_cleared');
    expect(cleared).toEqual([
      expect.objectContaining({ cycleName: DEMO_WORKSPACE.cycle.previous.name, count: done }),
    ]);

    const templates = (await request(`${base}/issue-templates`, { actor: owner })).json();
    expect(templates.templates).toEqual([
      expect.objectContaining({ name: DEMO_WORKSPACE.template.name, priority: 'HIGH' }),
    ]);
    const releases = (await request(`${base}/releases`, { actor: owner })).json();
    const inRelease = DEMO_WORKSPACE.issues.filter((issue) =>
      (DEMO_WORKSPACE.release.issues as readonly string[]).includes(issue.title),
    );
    expect(releases.releases).toEqual([
      expect.objectContaining({
        name: DEMO_WORKSPACE.release.name,
        shippedAt: null,
        total: inRelease.length,
        done: inRelease.filter((issue) => issue.status === 'DONE').length,
      }),
    ]);
    expect(releases.releases[0].targetOn > wallDay(new Date())).toBe(true);

    // Triage on, the owner watching, two suggestions waiting off the board.
    const triage = (
      await request(`${base}/projects/${made.projectId}/triage`, { actor: owner })
    ).json();
    expect(triage.items.map((item: { title: string }) => item.title)).toEqual(
      DEMO_WORKSPACE.triage.waiting.map((waiting) => waiting.title),
    );
    expect(triage.watcher).toEqual(expect.objectContaining({ id: owner.id }));

    const meetings = (await request(`${base}/meetings`, { actor: owner })).json();
    const notes = (
      await request(`${base}/meetings/${meetings.meetings[0].id}/notes`, { actor: owner })
    ).json();
    expect(notes.notes).toContain('- [ ] Ask legal to read the pricing page');
  });

  test('its open work is due on the days the demo sets, and its maker’s share is on their Today', async () => {
    const before = new Date();
    const { owner, made } = await makeDemo('Pacific/Auckland');
    const issues = (
      await request(`/workspaces/${made.workspace.id}/projects/${made.projectId}/issues`, {
        actor: owner,
      })
    ).json().issues as { title: string; dueOn: string | null }[];
    // The server counts from its own moment: if midnight in Auckland falls
    // between this test's two readings of the clock, either day is right.
    const after = new Date();
    const [first, second] = [before, after].map((at) => demoDueDays(at, 'Pacific/Auckland'));
    const agrees = (due: ReadonlyMap<string, string>) =>
      issues.every((issue) => issue.dueOn === (due.get(issue.title) ?? null));
    const expected = second && agrees(second) ? second : first!;
    expect(expected.size).toBeGreaterThan(0);
    for (const issue of issues) expect(issue.dueOn).toBe(expected.get(issue.title) ?? null);

    // The work given to its maker is on their Today, soonest first.
    const today = (await request(`/workspaces/${made.workspace.id}/today`, { actor: owner })).json()
      .issues as { title: string }[];
    const soonest = [...DEMO_MINE].sort((a, b) =>
      (expected.get(a) ?? '') < (expected.get(b) ?? '') ? -1 : 1,
    );
    expect(today.map((i) => i.title)).toEqual(soonest);
  });

  test('its issues carry the demo labels, each described', async () => {
    const { owner, made } = await makeDemo('Europe/London');
    const base = `/workspaces/${made.workspace.id}`;
    const labels = (await request(`${base}/labels`, { actor: owner })).json().labels as {
      id: string;
      name: string;
      description: string | null;
    }[];
    expect(labels.map((l) => l.name).sort()).toEqual(
      DEMO_WORKSPACE.labels.map((l) => l.name).sort(),
    );
    for (const label of labels) expect(label.description).toBeTruthy();
    const nameOf = new Map(labels.map((l) => [l.id, l.name]));
    const issues = (
      await request(`${base}/projects/${made.projectId}/issues`, { actor: owner })
    ).json().issues as { title: string; labelIds: string[] }[];
    const carried = issues.flatMap((issue) =>
      issue.labelIds.map((id) => ({ title: issue.title, label: nameOf.get(id) ?? '' })),
    );
    const byPair = (a: { title: string; label: string }, b: { title: string; label: string }) =>
      `${a.title}/${a.label}` < `${b.title}/${b.label}` ? -1 : 1;
    expect(carried.sort(byPair)).toEqual([...DEMO_ISSUE_LABELS].sort(byPair));
  });

  test('its issues carry their written descriptions, and the rest none', async () => {
    const { owner, made } = await makeDemo('Europe/London');
    const base = `/workspaces/${made.workspace.id}`;
    // The board's list leaves descriptions out, so each is read on its own.
    const listed = (
      await request(`${base}/projects/${made.projectId}/issues`, { actor: owner })
    ).json().issues as { id: string }[];
    const issues = await Promise.all(
      listed.map(
        async ({ id }) =>
          (await request(`${base}/issues/${id}`, { actor: owner })).json().issue as {
            title: string;
            description: string | null;
          },
      ),
    );
    const board = new Set<string>(DEMO_WORKSPACE.issues.map((i) => i.title));
    const boardIssues = issues.filter((issue) => board.has(issue.title));
    expect(boardIssues.length).toBe(board.size);
    const written = new Map(
      DEMO_WORKSPACE.issues.flatMap((i) =>
        'description' in i ? [[i.title, i.description] as const] : [],
      ),
    );
    expect(written.size).toBeGreaterThan(0);
    for (const issue of boardIssues) {
      expect(issue.description).toBe(written.get(issue.title) ?? null);
    }
  });

  test('the board list counts each card’s checklist without sending its description', async () => {
    const { owner, made } = await makeDemo('Europe/London');
    const listed = (
      await request(`/workspaces/${made.workspace.id}/projects/${made.projectId}/issues`, {
        actor: owner,
      })
    ).json().issues as { title: string; checklist: unknown; description?: unknown }[];
    for (const issue of listed) {
      expect(issue.description).toBeUndefined();
      const own = DEMO_WORKSPACE.issues.find((i) => i.title === issue.title);
      const words = own && 'description' in own ? own.description : null;
      expect(issue.checklist).toEqual(checklistProgress(words));
    }
    expect(listed.find((i) => i.title === 'Draft the new navigation')?.checklist).toEqual({
      done: 2,
      total: 4,
    });
  });

  test('it has a space with a question waiting for an answer, followed by its maker', async () => {
    const { owner, made } = await makeDemo('Europe/London');
    const base = `/workspaces/${made.workspace.id}`;
    const spaces = (await request(`${base}/spaces`, { actor: owner })).json().spaces as {
      id: string;
      name: string;
      threadCount: number;
      unansweredCount: number;
      following: boolean;
    }[];
    const { space } = DEMO_WORKSPACE;
    expect(spaces).toHaveLength(1);
    expect(spaces[0]).toMatchObject({
      name: space.name,
      threadCount: space.threads.length,
      unansweredCount: space.threads.filter((t) => t.kind === 'question').length,
      following: true,
    });
    const threads = (
      await request(`${base}/spaces/${spaces[0]!.id}/threads`, { actor: owner })
    ).json().threads as { title: string; kind: string }[];
    expect(threads.map((t) => t.title).sort()).toEqual(space.threads.map((t) => t.title).sort());
  });

  test('asking again returns the same demo rather than another', async () => {
    const { owner, made } = await makeDemo();
    const again = await request('/workspaces/demo', { method: 'POST', actor: owner, payload: {} });
    expect(again.statusCode).toBe(201);
    expect((again.json() as Made).workspace.id).toBe(made.workspace.id);
    const listed = (await request('/workspaces', { actor: owner })).json().workspaces as {
      id: string;
      demo: boolean;
    }[];
    expect(listed.filter((w) => w.demo).map((w) => w.id)).toEqual([made.workspace.id]);
  });

  test('two requests at once make one demo', async () => {
    const owner = await createActor('Owner');
    const ask = () => request('/workspaces/demo', { method: 'POST', actor: owner, payload: {} });
    const [first, second] = await Promise.all([ask(), ask()]);
    expect((first.json() as Made).workspace.id).toBe((second.json() as Made).workspace.id);
    const listed = (await request('/workspaces', { actor: owner })).json().workspaces as {
      demo: boolean;
    }[];
    expect(listed.filter((w) => w.demo)).toHaveLength(1);
  });

  test('a demo whose board was deleted is found again and given a new board', async () => {
    const { owner, made } = await makeDemo();
    const base = `/workspaces/${made.workspace.id}`;
    const removed = await request(`${base}/projects/${made.projectId}`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
    const again = (
      await request('/workspaces/demo', { method: 'POST', actor: owner, payload: {} })
    ).json() as Made;
    expect(again.workspace.id).toBe(made.workspace.id);
    expect(again.projectId).not.toBe(made.projectId);
    const issues = (
      await request(`${base}/projects/${again.projectId}/issues`, { actor: owner })
    ).json().issues as unknown[];
    expect(issues).toHaveLength(DEMO_WORKSPACE.issues.length);
  });

  test('a zone it does not know sets the meeting in UTC; signed out is refused', async () => {
    const { owner, made } = await makeDemo('Not/AZone');
    const meetings = (
      await request(`/workspaces/${made.workspace.id}/meetings`, { actor: owner })
    ).json().meetings as { timeZone: string }[];
    expect(meetings[0]!.timeZone).toBe('UTC');
    const anonymous = await request('/workspaces/demo', { method: 'POST', payload: {} });
    expect(anonymous.statusCode).toBe(401);
  });
});

describe('when the demo meeting starts', () => {
  test('10:00 local on the next weekday, skipping the weekend', () => {
    // Friday 2026-11-20, 15:00 in New York: the next weekday is Monday.
    const friday = new Date('2026-11-20T20:00:00Z');
    const start = demoMeetingStart(friday, 'America/New_York');
    expect(start.toISOString()).toBe('2026-11-23T15:00:00.000Z');
    // Tuesday in Tokyo: Wednesday 10:00 there.
    const tuesday = new Date('2026-11-24T03:00:00Z');
    expect(demoMeetingStart(tuesday, 'Asia/Tokyo').toISOString()).toBe('2026-11-25T01:00:00.000Z');
  });
});

describe("the demo's automation rule", () => {
  test('meets the demo issues as they were filed: it comments on the urgent one', async () => {
    const { owner, made } = await makeDemo();
    const { db } = await getHarness();
    for (let pass = 0; pass < 10; pass++) {
      if ((await runAutomationJobs(db, 'test-runner', { error() {} })) === 0) break;
    }
    const base = `/workspaces/${made.workspace.id}`;
    const rules = (await request(`${base}/automations`, { actor: owner })).json().rules as {
      id: string;
      name: string;
      runs: { applied: number; unmatched: number };
    }[];
    expect(rules.map((r) => r.name)).toEqual([DEMO_WORKSPACE.rule.name]);
    const urgent = DEMO_WORKSPACE.issues.filter((i) => i.priority === 'URGENT');
    expect(rules[0]!.runs).toMatchObject({
      applied: urgent.length,
      // The follow-up from last week's notes is filed after the rule too.
      unmatched: DEMO_WORKSPACE.issues.length + 1 - urgent.length,
    });
    const runs = (
      await request(`${base}/automations/${rules[0]!.id}/runs`, { actor: owner })
    ).json().runs as { outcome: string; issue: { id: string; title: string } | null }[];
    const acted = runs.filter((r) => r.outcome === 'applied');
    expect(acted.map((r) => r.issue?.title)).toEqual(urgent.map((i) => i.title));
    const comments = (
      await request(`${base}/issues/${acted[0]!.issue!.id}/comments`, { actor: owner })
    ).json().comments as { body: string }[];
    expect(comments.map((c) => c.body).join('\n')).toContain(DEMO_WORKSPACE.rule.action.body);
  });
});

describe("the demo's decisions", () => {
  type Summary = {
    id: string;
    key: string;
    title: string;
    status: string;
    revisitOn: string | null;
    ownerId: string | null;
    projectId: string | null;
  };

  test('one standing, one superseded by another, one to look at again, one from a message', async () => {
    const now = new Date();
    const { owner, made } = await makeDemo('Europe/London');
    const base = `/workspaces/${made.workspace.id}`;
    const listed = (await request(`${base}/decisions`, { actor: owner })).json()
      .decisions as Summary[];
    const byTitle = new Map(listed.map((decision) => [decision.title, decision]));
    const set = RELAUNCH_DECISIONS;
    // The set, the decision recorded at the kick-off and the retrospective's card.
    expect(listed).toHaveLength(7);
    expect(byTitle.get(set.decided.title)?.status).toBe('decided');
    expect(byTitle.get(set.superseded.title)?.status).toBe('superseded');
    expect(byTitle.get(set.replacement.title)?.status).toBe('decided');
    expect(byTitle.get(set.revisit.title)).toMatchObject({
      status: 'decided',
      revisitOn: expect.any(String),
    });
    expect(byTitle.get(set.revisit.title)!.revisitOn! > wallDay(now)).toBe(true);
    expect(byTitle.get(set.fromMessage.title)?.status).toBe('proposed');
    const setTitles = new Set(Object.values(set).map((decision) => decision.title));
    for (const decision of listed.filter((d) => setTitles.has(d.title))) {
      expect(decision).toMatchObject({ ownerId: owner.id, projectId: made.projectId });
    }

    const replaced = (
      await request(`${base}/decisions/${byTitle.get(set.superseded.title)!.id}`, { actor: owner })
    ).json();
    expect(JSON.stringify(replaced)).toContain(byTitle.get(set.replacement.title)!.id);

    const sources = (
      await request(`${base}/decisions/${byTitle.get(set.fromMessage.title)!.id}/sources`, {
        actor: owner,
      })
    ).json().sources as { kind: string; state: string; title: string | null }[];
    expect(sources).toEqual([
      expect.objectContaining({ kind: 'message', state: 'shown', title: '#relaunch' }),
    ]);
  });

  test('every decided one verifies against its signed record', async () => {
    const { owner, made } = await makeDemo('Europe/London');
    const base = `/workspaces/${made.workspace.id}`;
    const listed = (await request(`${base}/decisions`, { actor: owner })).json()
      .decisions as Summary[];
    const decided = listed.filter((decision) => decision.status !== 'proposed');
    // The set's four and the one recorded at the kick-off.
    expect(decided).toHaveLength(5);
    for (const decision of decided) {
      const verified = (
        await request(`${base}/decisions/${decision.id}/verify`, { actor: owner })
      ).json();
      expect(verified.state).toBe('intact');
    }
    const events = (await request(`${base}/audit/events`, { actor: owner })).json().events as {
      type: string;
    }[];
    expect(events.map((event) => event.type)).toContain('decision.superseded');
    const chain = (
      await request(`${base}/audit/verify?full=1`, { method: 'POST', actor: owner })
    ).json();
    expect(chain).toMatchObject({ ok: true, broken: null });
  });
});

describe("the demo's kick-off and retrospective", () => {
  test('last week’s kick-off was held: its notes recorded a decision and made an issue', async () => {
    const { owner, made } = await makeDemo('Europe/London');
    const { issueId, startsAt } = await expectPastMeeting(
      owner,
      made.workspace.id,
      DEMO_WORKSPACE.pastMeeting,
      1,
    );
    const wall = wallOf(startsAt, 'Europe/London');
    expect(wall).toMatchObject({ hour: DEMO_WORKSPACE.pastMeeting.hour, minute: 0 });
    const weekday = new Date(Date.UTC(wall.year, wall.month - 1, wall.day)).getUTCDay();
    expect([0, 6]).not.toContain(weekday);
    // The issue is on the demo's board, not waiting in its triage.
    const board = (
      await request(`/workspaces/${made.workspace.id}/projects/${made.projectId}/issues`, {
        actor: owner,
      })
    ).json().issues as { id: string }[];
    expect(board.map((issue) => issue.id)).toContain(issueId);
  });

  test('the cycle just ended has a retrospective, one card a decision waiting to be decided', async () => {
    const { owner, made } = await makeDemo('Europe/London');
    await expectRetro(
      owner,
      made.workspace.id,
      made.projectId,
      DEMO_WORKSPACE.retro.cards,
      new Map([['you', owner.id]]),
    );
  });

  test('a past meeting on a weekend moves back to the Friday', () => {
    // Monday 14 December 2026, 08:00 in London: a week back is a Monday.
    expect(
      demoPastMeetingStart(new Date('2026-12-14T08:00:00Z'), 'Europe/London').toISOString(),
    ).toBe('2026-12-07T10:00:00.000Z');
    // Sunday 20 December: a week back is a Sunday, so the Friday before it.
    expect(
      demoPastMeetingStart(new Date('2026-12-20T08:00:00Z'), 'Europe/London').toISOString(),
    ).toBe('2026-12-11T10:00:00.000Z');
  });
});
