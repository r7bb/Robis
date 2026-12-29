import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  auditEvents,
  countUsage,
  pruneUsageCounts,
  recordAudit,
  usageCounts,
  usageReport,
  workspaces,
} from '@robis/database';
import { usageReportLines } from '@robis/scripts/usage/report-table.ts';
import {
  shownUsage,
  USAGE_FEATURES,
  USAGE_FROM_AUDIT,
  type UsageFeature,
  usageFeatureOfAudit,
} from '@robis/shared';
import { cleanupSessions } from '@robis/worker/handlers';
import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  refusal,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Honest usage counts (X5). Done when: a workspace that has not opted in
 * sends nothing, and counts below ten never appear.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 24 * 60 * 60 * 1000;
const dayBefore = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 10);

const setCounts = (actor: Actor, workspaceId: string, enabled: boolean) =>
  request(`/workspaces/${workspaceId}/usage-counts`, {
    method: 'PUT',
    actor,
    payload: { enabled },
  });

const readCounts = (actor: Actor, workspaceId: string) =>
  request(`/workspaces/${workspaceId}/usage-counts`, { actor });

async function storedRows(workspaceId?: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select()
    .from(usageCounts)
    .where(workspaceId ? eq(usageCounts.workspaceId, workspaceId) : undefined);
  return rows;
}

/** What is stored for a workspace, as feature to count over every day. */
async function countsOf(workspaceId: string): Promise<Partial<Record<UsageFeature, number>>> {
  const totals: Partial<Record<UsageFeature, number>> = {};
  for (const row of await storedRows(workspaceId)) {
    const feature = row.feature as UsageFeature;
    totals[feature] = (totals[feature] ?? 0) + row.count;
  }
  return totals;
}

/**
 * The features a person can reach through the API in a few steps, used
 * once each: an issue filed and moved, a comment, a decision proposed
 * and decided, a post, a chat message and Rewind opened.
 */
async function useThroughTheApi(owner: Actor, workspaceId: string) {
  const ws = `/workspaces/${workspaceId}`;
  const project = await createProject(owner, workspaceId);
  const filed = await request(`${ws}/projects/${project.id}/issues`, {
    method: 'POST',
    actor: owner,
    payload: { title: 'Fix the login page' },
  });
  expect(filed.statusCode).toBe(201);
  const issueId = filed.json().issue.id as string;
  const moved = await request(`${ws}/issues/${issueId}`, {
    method: 'PATCH',
    actor: owner,
    payload: { status: 'IN_PROGRESS' },
  });
  expect(moved.statusCode).toBe(200);
  const commented = await request(`${ws}/issues/${issueId}/comments`, {
    method: 'POST',
    actor: owner,
    payload: { body: 'Booked for Monday' },
  });
  expect(commented.statusCode).toBe(201);

  const proposed = await request(`${ws}/decisions`, {
    method: 'POST',
    actor: owner,
    payload: {
      title: 'Ship on Fridays',
      statement: 'We ship on Fridays',
      rationale: 'Fewer clashes with planning',
      confidence: 'medium',
      ownerId: owner.id,
      options: [
        { label: 'Friday', chosen: true, reason: 'Quiet day' },
        { label: 'Monday', chosen: false, reason: 'Too soon after the weekend' },
      ],
    },
  });
  expect(proposed.statusCode).toBe(201);
  const decided = await request(`${ws}/decisions/${proposed.json().decision.id}/decide`, {
    method: 'POST',
    actor: owner,
  });
  expect(decided.statusCode).toBe(200);

  const posted = await request(`${ws}/posts`, {
    method: 'POST',
    actor: owner,
    payload: { body: 'Shipped the login page' },
  });
  expect(posted.statusCode).toBe(201);

  const channel = (await request(`${ws}/channels`, { actor: owner })).json().channels[0];
  const sent = await request(`${ws}/channels/${channel.id}/messages`, {
    method: 'POST',
    actor: owner,
    payload: { body: 'Morning' },
  });
  expect(sent.statusCode).toBe(201);

  const rewound = await request(`${ws}/projects/${project.id}/rewind/changes`, { actor: owner });
  expect(rewound.statusCode).toBe(200);
}

const THROUGH_THE_API: Partial<Record<UsageFeature, number>> = {
  'issue.created': 1,
  'issue.moved': 1,
  'comment.written': 1,
  'decision.proposed': 1,
  'decision.decided': 1,
  'post.created': 1,
  'chat.message_sent': 1,
  'rewind.opened': 1,
};

/**
 * Every counted feature, once each, the rest of the way: each audit event
 * that counts toward one recorded as its change would record it, and each
 * use counted by a route counted as that route counts it.
 */
async function useEveryFeatureDirectly(actor: Actor, workspaceId: string) {
  const { db } = await getHarness();
  for (const eventType of Object.keys(USAGE_FROM_AUDIT)) {
    await db.transaction((tx) =>
      recordAudit(
        tx,
        { id: actor.id, kind: 'human' },
        { workspaceId, entityType: 'workspace', entityId: workspaceId, eventType, payload: {} },
      ),
    );
  }
  await countUsage(db, workspaceId, 'chat.message_sent');
  await countUsage(db, workspaceId, 'rewind.opened');
}

describe('the list of what is counted', () => {
  test('every audit event counted names a feature in the list, and only two features are counted by routes', () => {
    for (const feature of Object.values(USAGE_FROM_AUDIT)) {
      expect(USAGE_FEATURES).toContain(feature);
    }
    const fromAudit = new Set(Object.values(USAGE_FROM_AUDIT));
    expect(USAGE_FEATURES.filter((feature) => !fromAudit.has(feature))).toEqual([
      'chat.message_sent',
      'rewind.opened',
    ]);
    expect(USAGE_FEATURES).toHaveLength(20);
    expect(usageFeatureOfAudit('issue.status_changed')).toBe('issue.moved');
    expect(usageFeatureOfAudit('member.added')).toBeNull();
    // An inherited name is not an event.
    expect(usageFeatureOfAudit('toString')).toBeNull();
  });

  test('a figure below ten has no number', () => {
    expect(shownUsage(null)).toEqual({ count: null, fewerThanTen: true });
    expect(shownUsage(0)).toEqual({ count: null, fewerThanTen: true });
    expect(shownUsage(9)).toEqual({ count: null, fewerThanTen: true });
    expect(shownUsage(10)).toEqual({ count: 10, fewerThanTen: false });
  });
});

describe('a workspace that has not opted in', () => {
  test('is off from the start, and keeps nothing at all whatever is used', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const read = await readCounts(owner, workspace.id);
    expect(read.statusCode).toBe(200);
    expect(read.json()).toMatchObject({ optedIn: false, features: [] });

    await useThroughTheApi(owner, workspace.id);
    await useEveryFeatureDirectly(owner, workspace.id);

    expect(await storedRows()).toEqual([]);
  });

  test('every workspace already made starts off too: the column is false unless set', async () => {
    const { ownerDb } = await getHarness();
    const [column] = (await ownerDb.execute(sql`
      select is_nullable, column_default from information_schema.columns
      where table_name = 'workspaces' and column_name = 'usage_counts_opt_in'`)) as unknown as {
      is_nullable: string;
      column_default: string;
    }[];
    expect(column).toEqual({ is_nullable: 'NO', column_default: 'false' });
  });
});

describe('a workspace that has opted in', () => {
  test('counts each use toward its feature, and nothing else', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const other = await createWorkspace(owner, 'Other');
    expect((await setCounts(owner, workspace.id, true)).json().optedIn).toBe(true);

    await useThroughTheApi(owner, workspace.id);
    expect(await countsOf(workspace.id)).toEqual(THROUGH_THE_API);

    await useEveryFeatureDirectly(owner, workspace.id);
    const counted = await countsOf(workspace.id);
    expect(Object.keys(counted).sort()).toEqual([...USAGE_FEATURES].sort());
    for (const feature of USAGE_FEATURES) {
      expect(counted[feature]).toBe((THROUGH_THE_API[feature] ?? 0) + 1);
    }
    // Another workspace of the same owner, not opted in, has none.
    await useEveryFeatureDirectly(owner, other.id);
    expect(await storedRows(other.id)).toEqual([]);
    // One row per feature for the day: the count goes up, rows do not pile up.
    expect(await storedRows(workspace.id)).toHaveLength(USAGE_FEATURES.length);
  });

  test('a row holds the workspace, the day, the feature and a count: no content, no person', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    await setCounts(owner, workspace.id, true);
    await useThroughTheApi(owner, workspace.id);

    const { ownerDb } = await getHarness();
    const columns = (await ownerDb.execute(sql`
      select column_name from information_schema.columns
      where table_name = 'usage_counts' order by ordinal_position`)) as unknown as {
      column_name: string;
    }[];
    expect(columns.map((column) => column.column_name)).toEqual([
      'workspace_id',
      'day',
      'feature',
      'count',
    ]);
    const stored = JSON.stringify(await storedRows(workspace.id));
    for (const word of ['Fix the login page', 'Morning', 'Ship on Fridays', owner.id, owner.name]) {
      expect(stored).not.toContain(word);
    }
    // The database itself takes only a name from the list as the feature,
    // and every name in the list.
    const free = ownerDb
      .insert(usageCounts)
      .values({ workspaceId: workspace.id, day: dayBefore(0), feature: 'Fix the login', count: 1 });
    expect(await refusal(free)).toContain('usage_counts_feature_known');
    for (const feature of USAGE_FEATURES) {
      await ownerDb
        .insert(usageCounts)
        .values({ workspaceId: workspace.id, day: dayBefore(400), feature, count: 1 });
    }
  });
});

describe('the switch', () => {
  test('is the owner’s alone: admins, members, guests and agents can neither turn it nor read the counts', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const others: Actor[] = [];
    for (const role of ['ADMIN', 'MEMBER', 'GUEST'] as const) {
      const person = await createActor(role);
      await addMember(owner, workspace.id, person, role);
      others.push(person);
    }
    for (const person of others) {
      expect((await setCounts(person, workspace.id, true)).statusCode).toBe(403);
      expect((await readCounts(person, workspace.id)).statusCode).toBe(403);
    }
    const agentMade = await request(`/workspaces/${workspace.id}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Counter bot', role: 'MEMBER' },
    });
    expect(agentMade.statusCode).toBe(201);
    const headers = { authorization: `Bearer ${agentMade.json().token.secret}` };
    const asAgent = await request(`/workspaces/${workspace.id}/usage-counts`, {
      method: 'PUT',
      headers,
      payload: { enabled: true },
    });
    expect(asAgent.statusCode).toBe(403);
    const stranger = await createActor('Stranger');
    expect((await setCounts(stranger, workspace.id, true)).statusCode).toBe(404);

    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select({ optedIn: workspaces.usageCountsOptIn })
      .from(workspaces)
      .where(eq(workspaces.id, workspace.id));
    expect(row?.optedIn).toBe(false);
    expect((await setCounts(owner, workspace.id, true)).statusCode).toBe(200);
  });

  test('turned off, stops counting at once and deletes this workspace’s counts, audited both ways', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const other = await createWorkspace(owner, 'Other');
    await setCounts(owner, workspace.id, true);
    await setCounts(owner, other.id, true);
    await useEveryFeatureDirectly(owner, workspace.id);
    await useEveryFeatureDirectly(owner, other.id);
    // Days counted earlier go too, not only today's.
    const { ownerDb } = await getHarness();
    await ownerDb.insert(usageCounts).values({
      workspaceId: workspace.id,
      day: dayBefore(20),
      feature: 'post.created',
      count: 40,
    });

    const off = await setCounts(owner, workspace.id, false);
    expect(off.statusCode).toBe(200);
    expect(off.json().optedIn).toBe(false);
    expect(await storedRows(workspace.id)).toEqual([]);
    await useEveryFeatureDirectly(owner, workspace.id);
    expect(await storedRows(workspace.id)).toEqual([]);
    // The workspace still sharing keeps what it shares.
    expect(await storedRows(other.id)).toHaveLength(USAGE_FEATURES.length);

    const events = await ownerDb
      .select({ eventType: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          inArray(auditEvents.eventType, [
            'workspace.usage_counts_on',
            'workspace.usage_counts_off',
          ]),
        ),
      )
      .orderBy(auditEvents.seq);
    expect(events.map((event) => event.eventType)).toEqual([
      'workspace.usage_counts_on',
      'workspace.usage_counts_off',
    ]);
  });
});

describe('the owner’s view', () => {
  test('shows the last 30 days per feature, and nothing below ten', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const other = await createWorkspace(owner, 'Other');
    await setCounts(owner, workspace.id, true);
    await setCounts(owner, other.id, true);
    const { ownerDb } = await getHarness();
    const row = (workspaceId: string, days: number, feature: UsageFeature, count: number) => ({
      workspaceId,
      day: dayBefore(days),
      feature,
      count,
    });
    await ownerDb
      .insert(usageCounts)
      .values([
        row(workspace.id, 0, 'issue.created', 5),
        row(workspace.id, 3, 'issue.created', 4),
        row(workspace.id, 0, 'comment.written', 10),
        row(workspace.id, 1, 'decision.decided', 6),
        row(workspace.id, 2, 'decision.decided', 6),
        row(workspace.id, 40, 'document.created', 50),
        row(other.id, 0, 'issue.moved', 100),
      ]);

    const read = await readCounts(owner, workspace.id);
    expect(read.statusCode).toBe(200);
    const body = read.json() as {
      optedIn: boolean;
      features: { feature: string; count: number | null; fewerThanTen: boolean }[];
    };
    expect(body.optedIn).toBe(true);
    expect(body.features.map((entry) => entry.feature)).toEqual([...USAGE_FEATURES]);
    const of = (feature: UsageFeature) => body.features.find((entry) => entry.feature === feature);
    expect(of('issue.created')).toEqual({
      feature: 'issue.created',
      count: null,
      fewerThanTen: true,
    });
    expect(of('comment.written')?.count).toBe(10);
    expect(of('decision.decided')?.count).toBe(12);
    // Older than 30 days, and another workspace's: neither is here.
    expect(of('document.created')?.fewerThanTen).toBe(true);
    expect(of('issue.moved')?.fewerThanTen).toBe(true);
    for (const entry of body.features) {
      if (entry.count !== null) expect(entry.count).toBeGreaterThanOrEqual(10);
    }
  });
});

describe('the server’s report', () => {
  test('adds every opted in workspace together, never shows one, and never a number below ten', async () => {
    const owner = await createActor('Owner');
    const { ownerDb } = await getHarness();
    const sharing: { id: string; name: string }[] = [];
    for (let index = 0; index < 11; index++) {
      const made = await createWorkspace(owner, `Team ${index + 1}`);
      await setCounts(owner, made.id, true);
      sharing.push(made);
    }
    const quiet = await createWorkspace(owner, 'Not sharing');
    const rows = [
      // Eleven workspaces each filed two issues: 22 uses by 11 workspaces.
      ...sharing.map((made) => ({
        workspaceId: made.id,
        day: dayBefore(1),
        feature: 'issue.created',
        count: 2,
      })),
      // Three workspaces wrote 300 comments: a total, but too few workspaces.
      ...sharing.slice(0, 3).map((made) => ({
        workspaceId: made.id,
        day: dayBefore(2),
        feature: 'comment.written',
        count: 100,
      })),
      // One opened Rewind four times.
      { workspaceId: sharing[0]!.id, day: dayBefore(0), feature: 'rewind.opened', count: 4 },
      // Long ago, outside the 30 days.
      { workspaceId: sharing[0]!.id, day: dayBefore(45), feature: 'post.created', count: 500 },
      // A row left in a workspace that does not share is never read.
      { workspaceId: quiet.id, day: dayBefore(0), feature: 'story.posted', count: 900 },
    ];
    await ownerDb.insert(usageCounts).values(rows);

    const report = await usageReport(ownerDb);
    expect(Object.keys(report).sort()).toEqual(['features', 'from', 'sharing', 'to']);
    expect(report.sharing).toEqual({ count: 11, fewerThanTen: false });
    const of = (feature: UsageFeature) => report.features.find((row) => row.feature === feature);
    expect(of('issue.created')).toEqual({
      feature: 'issue.created',
      total: { count: 22, fewerThanTen: false },
      workspaces: { count: 11, fewerThanTen: false },
    });
    expect(of('comment.written')).toEqual({
      feature: 'comment.written',
      total: { count: 300, fewerThanTen: false },
      workspaces: { count: null, fewerThanTen: true },
    });
    expect(of('rewind.opened')?.total).toEqual({ count: null, fewerThanTen: true });
    expect(of('post.created')?.total.fewerThanTen).toBe(true);
    expect(of('story.posted')?.total.fewerThanTen).toBe(true);
    for (const row of report.features) {
      expect(Object.keys(row).sort()).toEqual(['feature', 'total', 'workspaces']);
    }

    const lines = usageReportLines(report);
    const printed = lines.join('\n');
    expect(printed).toContain('fewer than 10');
    for (const made of [...sharing, quiet]) {
      expect(printed).not.toContain(made.id);
      expect(printed).not.toContain(made.name);
    }
    // Past the heading (its dates), every number printed is ten or more.
    for (const line of lines.slice(1)) {
      for (const figure of line.match(/\d[\d,]*/g) ?? []) {
        expect(Number(figure.replaceAll(',', ''))).toBeGreaterThanOrEqual(10);
      }
    }
  });

  test('with fewer than ten workspaces sharing, says only that', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    await setCounts(owner, workspace.id, true);
    const report = await usageReport((await getHarness()).ownerDb);
    expect(report.sharing).toEqual({ count: null, fewerThanTen: true });
    expect(usageReportLines(report)[1]).toBe('Workspaces sharing their counts: fewer than 10');
  });
});

describe('keeping', () => {
  test('counts go after 13 months; newer ones stay', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    await setCounts(owner, workspace.id, true);
    const { ownerDb } = await getHarness();
    const now = new Date('2026-12-29T12:00:00Z');
    await ownerDb.insert(usageCounts).values([
      { workspaceId: workspace.id, day: '2025-11-28', feature: 'issue.created', count: 3 },
      { workspaceId: workspace.id, day: '2025-11-29', feature: 'issue.created', count: 3 },
      { workspaceId: workspace.id, day: '2026-12-01', feature: 'issue.created', count: 3 },
    ]);
    expect(await pruneUsageCounts(ownerDb, now)).toBe(1);
    expect((await storedRows(workspace.id)).map((row) => row.day).sort()).toEqual([
      '2025-11-29',
      '2026-12-01',
    ]);
  });

  test('the worker’s hourly cleanup does it, reading only the day', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const { ownerDb, workerDb } = await getHarness();
    await ownerDb.insert(usageCounts).values([
      { workspaceId: workspace.id, day: dayBefore(430), feature: 'post.created', count: 12 },
      { workspaceId: workspace.id, day: dayBefore(360), feature: 'post.created', count: 12 },
    ]);
    await cleanupSessions({}, { db: workerDb });
    expect((await storedRows(workspace.id)).map((row) => row.day)).toEqual([dayBefore(360)]);
  });
});
