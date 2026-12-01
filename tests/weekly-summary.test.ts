import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  DIGEST_HOUR_UTC,
  issues,
  projects,
  pruneWeeklySummaries,
  scanWeeklySummaries,
  users,
  WEEKLY_LISTED,
  weeklySummaries,
  workspaces,
} from '@robis/database';
import { type Mail, weeklySummaryMail } from '@robis/mailer';
import { eq } from 'drizzle-orm';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  getMailer,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * The Monday summary: off until someone asks for it; then, once a week,
 * what they finished, what is due, and any triage week of theirs, with a
 * link that turns it off. Nothing to say, no email; a retried job, one.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const WEB = 'http://localhost:3000';
const DAY_MS = 24 * 60 * 60 * 1000;
/** A Monday at the digest hour, and the Tuesday after it. */
const MONDAY = new Date(`2026-11-23T${String(DIGEST_HOUR_UTC).padStart(2, '0')}:30:00Z`);
const TUESDAY = new Date(MONDAY.getTime() + DAY_MS);
const MONDAY_EARLY = new Date('2026-11-23T03:00:00Z');
const dayFromToday = (days: number) =>
  new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);

async function mailTo(actor: Actor): Promise<Mail[]> {
  const mailer = await getMailer();
  return mailer.sent.filter((m) => m.to.toLowerCase() === actor.email.toLowerCase());
}

const want = (actor: Actor, enabled: boolean) =>
  request('/auth/me/weekly-summary', { method: 'PUT', payload: { enabled }, actor });

async function scanAt(now: Date) {
  const { workerDb } = await getHarness();
  return scanWeeklySummaries(workerDb, now);
}

async function fileIssue(actor: Actor, workspaceId: string, projectId: string, title: string) {
  const response = await request(`/workspaces/${workspaceId}/projects/${projectId}/issues`, {
    method: 'POST',
    payload: { title },
    actor,
  });
  expect(response.statusCode).toBe(201);
  return response.json().issue as { id: string; key: string };
}

/** Alice's workspace, Bob in it, asking for the summary; the mail so far cleared. */
async function team() {
  const alice = await createActor('Alice');
  const bob = await createActor('Bob');
  const workspace = await createWorkspace(alice, 'Northwind');
  const project = await createProject(alice, workspace.id);
  await addMember(alice, workspace.id, bob, 'MEMBER');
  expect((await want(bob, true)).statusCode).toBe(200);
  (await getMailer()).clear();
  return { alice, bob, workspace, project };
}

/** Bob's week: one finished, one due in two days, one overdue. */
async function busyWeek(alice: Actor, bob: Actor, workspaceId: string, projectId: string) {
  const { ownerDb } = await getHarness();
  const done = await fileIssue(alice, workspaceId, projectId, 'Ship the export');
  const soon = await fileIssue(alice, workspaceId, projectId, 'Write the release notes');
  const late = await fileIssue(alice, workspaceId, projectId, 'Answer the auditor');
  await ownerDb
    .update(issues)
    .set({ assigneeId: bob.id, status: 'DONE', completedAt: new Date(Date.now() - DAY_MS) })
    .where(eq(issues.id, done.id));
  await ownerDb
    .update(issues)
    .set({ assigneeId: bob.id, dueOn: dayFromToday(2) })
    .where(eq(issues.id, soon.id));
  await ownerDb
    .update(issues)
    .set({ assigneeId: bob.id, dueOn: dayFromToday(-3) })
    .where(eq(issues.id, late.id));
  return { done, soon, late };
}

describe('the setting', () => {
  test('is off until the person turns it on, and only theirs to change', async () => {
    const alice = await createActor('Alice');
    const before = (await request('/auth/me', { actor: alice })).json();
    expect(before.user.weeklySummary).toBe(false);
    const on = await want(alice, true);
    expect(on.json() as unknown).toEqual({ weeklySummary: true });
    expect((await request('/auth/me', { actor: alice })).json().user.weeklySummary).toBe(true);
    const anonymous = await request('/auth/me/weekly-summary', {
      method: 'PUT',
      payload: { enabled: true },
    });
    expect(anonymous.statusCode).toBe(401);
  });
});

describe('the Monday scan', () => {
  test('queues only on a Monday from the digest hour, and only for those who asked', async () => {
    const { alice, bob } = await team();
    expect(await scanAt(MONDAY_EARLY)).toBe(0);
    expect(await scanAt(TUESDAY)).toBe(0);
    expect(await scanAt(MONDAY)).toBe(1);
    await getMailer();
    // Asked for, but nothing to say this week: no email, and not queued again.
    expect(await mailTo(bob)).toEqual([]);
    expect(await mailTo(alice)).toEqual([]);
    expect(await scanAt(MONDAY)).toBe(0);
  });

  test('passes over an address never confirmed', async () => {
    const { bob } = await team();
    const { ownerDb } = await getHarness();
    await ownerDb.update(users).set({ emailVerifiedAt: null }).where(eq(users.id, bob.id));
    expect(await scanAt(MONDAY)).toBe(0);
  });
});

describe('the summary', () => {
  test('says what was finished and what is due, each with its link, and how to stop', async () => {
    const { alice, bob, workspace, project } = await team();
    const { done, soon, late } = await busyWeek(alice, bob, workspace.id, project.id);
    await scanAt(MONDAY);

    const [mail, ...more] = await mailTo(bob);
    expect(more).toEqual([]);
    expect(mail?.subject).toBe('Your week in Robis: 1 finished, 2 due');
    expect(mail?.text).toContain('Your week in Robis, from Monday 23 November.');
    expect(mail?.text).toContain('Northwind');
    expect(mail?.text).toContain(`${done.key} Ship the export`);
    expect(mail?.text).toContain(`${WEB}/workspaces/${workspace.id}/issues/${done.id}`);
    // The overdue one first, soonest due leading.
    const text = mail!.text;
    expect(text.indexOf(late.key)).toBeLessThan(text.indexOf(soon.key));
    expect(text).toMatch(new RegExp(`${late.key} Answer the auditor \\(overdue since `));
    expect(text).toMatch(new RegExp(`${soon.key} Write the release notes \\(due `));
    expect(text).toContain('You get this because the weekly summary by email is on.');
    expect(mail?.headers?.['List-Unsubscribe']).toMatch(/^<http:\/\/localhost:3000\/unsubscribe/);
    // Alice asked for nothing and gets nothing.
    expect(await mailTo(alice)).toEqual([]);
  });

  test('names a board whose triage is theirs this week, with what waits in it', async () => {
    const { alice, bob, workspace, project } = await team();
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(projects)
      .set({ triageEnabled: true, triageRota: [bob.id], triageRotaFrom: dayFromToday(0) })
      .where(eq(projects.id, project.id));
    const waiting = await fileIssue(alice, workspace.id, project.id, 'Login page is blank');
    await ownerDb
      .update(issues)
      .set({ triageEnteredAt: new Date() })
      .where(eq(issues.id, waiting.id));
    await scanAt(MONDAY);

    const [mail] = await mailTo(bob);
    expect(mail?.subject).toBe('Your week in Robis: your turn on triage');
    expect(mail?.text).toContain('Your week on triage:');
    expect(mail?.text).toContain('Web App: 1 waiting');
    expect(mail?.text).toContain(`${WEB}/workspaces/${workspace.id}/projects/${project.id}/triage`);
  });

  test('says the time they logged, which alone is something to say', async () => {
    const { alice, bob, workspace, project } = await team();
    const issue = await fileIssue(alice, workspace.id, project.id, 'Pairing');
    const logged = await request(`/workspaces/${workspace.id}/issues/${issue.id}/time`, {
      method: 'POST',
      actor: bob,
      payload: { minutes: 150, spentOn: dayFromToday(-1) },
    });
    expect(logged.statusCode).toBe(201);
    await scanAt(MONDAY);
    const [mail] = await mailTo(bob);
    expect(mail?.subject).toBe('Your week in Robis');
    expect(mail?.text).toContain('You logged 2h 30m here.');
  });

  test('goes once a week however often the scan or the job runs', async () => {
    const { alice, bob, workspace, project } = await team();
    await busyWeek(alice, bob, workspace.id, project.id);
    await scanAt(MONDAY);
    await getMailer();
    await scanAt(MONDAY);
    await scanAt(new Date(MONDAY.getTime() + 3 * 60 * 60 * 1000));
    expect(await mailTo(bob)).toHaveLength(1);
  });

  test('turned off after the scan, it is not sent', async () => {
    const { alice, bob, workspace, project } = await team();
    await busyWeek(alice, bob, workspace.id, project.id);
    await scanAt(MONDAY);
    await want(bob, false);
    expect(await mailTo(bob)).toEqual([]);
  });

  test('leaves out a workspace that requires two-factor while they have none', async () => {
    const { alice, bob, workspace, project } = await team();
    await busyWeek(alice, bob, workspace.id, project.id);
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(workspaces)
      .set({ requireTwoFactor: true })
      .where(eq(workspaces.id, workspace.id));
    await scanAt(MONDAY);
    expect(await mailTo(bob)).toEqual([]);
  });

  test('its link turns the summary off without signing in, once', async () => {
    const { alice, bob, workspace, project } = await team();
    await busyWeek(alice, bob, workspace.id, project.id);
    await scanAt(MONDAY);
    const [mail] = await mailTo(bob);
    const token = decodeURIComponent(
      new RegExp(`${WEB}/unsubscribe\\?token=([^\\s]+)`).exec(mail!.text)![1]!,
    );

    const preview = await request('/unsubscribe/preview', { method: 'POST', payload: { token } });
    expect(preview.json() as unknown).toEqual({ kinds: ['weekly_summary'] });
    const done = await request('/unsubscribe', { method: 'POST', payload: { token } });
    expect(done.json() as unknown).toEqual({ kinds: ['weekly_summary'] });
    expect((await request('/auth/me', { actor: bob })).json().user.weeklySummary).toBe(false);
    const again = await request('/unsubscribe', { method: 'POST', payload: { token } });
    expect(again.statusCode).toBe(404);
  });
});

describe('housekeeping', () => {
  test("forgets a week's record after thirty days, and keeps a recent one", async () => {
    const { bob } = await team();
    const { ownerDb, workerDb } = await getHarness();
    await ownerDb.insert(weeklySummaries).values([
      { userId: bob.id, week: '2026-09-07', createdAt: new Date(Date.now() - 40 * DAY_MS) },
      { userId: bob.id, week: '2026-11-23', createdAt: new Date() },
    ]);
    expect(await pruneWeeklySummaries(workerDb)).toBe(1);
    const left = await ownerDb.select({ week: weeklySummaries.week }).from(weeklySummaries);
    expect(left).toEqual([{ week: '2026-11-23' }]);
  });
});

describe('the email text', () => {
  test('counts what it does not list, and says a board with nothing waiting', () => {
    const issue = (n: number) => ({
      key: `WEB-${n}`,
      title: `Task\n${n}`,
      dueOn: null,
      link: `${WEB}/i/${n}`,
    });
    const mail = weeklySummaryMail(
      'bob@robis.test',
      { week: '2026-11-23', today: '2026-11-23' },
      [
        {
          name: 'Northwind',
          link: `${WEB}/workspaces/w/feed`,
          finished: {
            count: WEEKLY_LISTED + 3,
            issues: Array.from({ length: WEEKLY_LISTED }, (_, n) => issue(n + 1)),
          },
          due: { count: 0, issues: [] },
          triage: [{ project: 'Web App', waiting: 0, link: `${WEB}/t` }],
          logged: '6h 30m',
        },
      ],
      { unsubscribe: `${WEB}/unsubscribe?token=x`, settings: `${WEB}/account` },
    );
    expect(mail.subject).toBe(`Your week in Robis: ${WEEKLY_LISTED + 3} finished`);
    expect(mail.text).toContain(`...and 3 more: ${WEB}/workspaces/w/feed`);
    // A title's line break cannot start a line of its own in the email.
    expect(mail.text).toContain('WEB-1 Task 1');
    expect(mail.text).toContain('Web App: nothing waiting');
    expect(mail.text).toContain('You logged 6h 30m here.');
    expect(mail.text).not.toContain('Due in the coming week');
  });
});
