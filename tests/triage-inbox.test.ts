import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, issues, triggerOf } from '@robis/database';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';
import { handlers } from '@robis/worker/handlers';
import { Runner } from '@robis/worker/runner';
import { and, eq, like } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  addMember,
  breakSuggestions,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  refusal,
  request,
  resetDatabase,
  setSuggestions,
} from './harness.ts';

/**
 * The triage inbox: with it on, work from outside the team's own planning (a
 * token, an agent, something shared) waits off the board until a person
 * accepts it, declines it, marks it a copy, or snoozes it. Off, as every
 * project starts, nothing changes.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 24 * 60 * 60 * 1000;

async function setUp() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  const project = await createProject(owner, workspace.id, 'Web');
  const ws = `/workspaces/${workspace.id}`;
  const made = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Intake bot', role: 'MEMBER' },
  });
  const bot = { authorization: `Bearer ${made.json().token.secret}` };
  const file = async (by: Actor | Record<string, string>, payload: Record<string, unknown>) => {
    const response = await request(`${ws}/projects/${project.id}/issues`, {
      method: 'POST',
      ...('cookie' in by ? { actor: by as Actor } : { headers: by as Record<string, string> }),
      payload,
    });
    expect(response.statusCode).toBe(201);
    return response.json().issue as { id: string; key: string; triageEnteredAt: string | null };
  };
  const setTriage = (enabled: boolean, actor: Actor = owner) =>
    request(`${ws}/projects/${project.id}`, {
      method: 'PATCH',
      actor,
      payload: { triageEnabled: enabled },
    });
  const board = async () =>
    (await request(`${ws}/projects/${project.id}/issues`, { actor: owner }))
      .json()
      .issues.map((issue: { title: string }) => issue.title) as string[];
  const inbox = async (query = '') =>
    (await request(`${ws}/projects/${project.id}/triage${query}`, { actor: owner })).json() as {
      items: { id: string; title: string; createdBy: { kind: string } }[];
      snoozed: number;
      watcher: { id: string; name: string } | null;
    };
  const decide = (
    issueId: string,
    action: string,
    payload: unknown,
    by: Actor | Record<string, string> = owner,
  ) =>
    request(`${ws}/issues/${issueId}/triage/${action}`, {
      method: 'POST',
      ...('cookie' in by ? { actor: by as Actor } : { headers: by as Record<string, string> }),
      payload,
    });
  return { owner, member, workspace, project, ws, bot, file, setTriage, board, inbox, decide };
}

describe('what lands in triage', () => {
  test('with triage off, as every project starts, an agent’s issue goes on the board', async () => {
    const { bot, file, board, inbox } = await setUp();
    const filed = await file(bot, { title: 'From the bot' });
    expect(filed.triageEnteredAt).toBeNull();
    expect(await board()).toEqual(['From the bot']);
    expect((await inbox()).items).toEqual([]);
  });

  test('with it on, an agent’s, a token’s and a shared issue wait; the composer’s does not', async () => {
    const { owner, member, bot, file, setTriage, board, inbox, ws } = await setUp();
    expect((await setTriage(true)).json().project.triageEnabled).toBe(true);

    const made = await request('/me/tokens', {
      method: 'POST',
      actor: owner,
      payload: { name: 'Script', write: true, lifetimeDays: null, password: ACTOR_PASSWORD },
    });
    const script = { authorization: `Bearer ${made.json().secret}` };

    await file(bot, { title: 'From the bot', assigneeId: member.id, status: 'IN_PROGRESS' });
    await file(script, { title: 'From a script' });
    await file(member, { title: 'Shared to Robis', triage: true });
    await file(member, { title: 'Typed on the board' });

    expect(await board()).toEqual(['Typed on the board']);
    const waiting = (await inbox()).items;
    expect(waiting.map((item) => item.title)).toEqual([
      'From the bot',
      'From a script',
      'Shared to Robis',
    ]);
    expect(waiting[0]!.createdBy.kind).toBe('agent');

    // Waiting, it is nobody's and not yet started, whatever was asked.
    const { ownerDb } = await getHarness();
    const [fromBot] = await ownerDb
      .select({ status: issues.status, assigneeId: issues.assigneeId })
      .from(issues)
      .where(eq(issues.title, 'From the bot'));
    expect(fromBot).toEqual({ status: 'TODO', assigneeId: null });

    const listed = (await request(`${ws}/projects`, { actor: owner })).json().projects[0];
    expect(listed).toMatchObject({ openIssues: 1, triagePending: 3, triageEnabled: true });
  });

  test('a guest cannot turn triage on; a member can', async () => {
    const { owner, member, workspace, setTriage } = await setUp();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect((await setTriage(true, guest)).statusCode).toBe(403);
    expect((await setTriage(true, member)).statusCode).toBe(200);
  });

  test('the database keeps an inbox issue unplanned', async () => {
    const { bot, file, setTriage, member } = await setUp();
    await setTriage(true);
    const waiting = await file(bot, { title: 'Waiting' });
    const { ownerDb } = await getHarness();
    expect(
      await refusal(
        ownerDb.update(issues).set({ assigneeId: member.id }).where(eq(issues.id, waiting.id)),
      ),
    ).toContain('issues_triage_unplanned');
  });
});

describe('editing while it waits', () => {
  test('its words may change; its column, owner and plan wait for a decision', async () => {
    const { ws, bot, file, setTriage, member } = await setUp();
    await setTriage(true);
    const waiting = await file(bot, { title: 'Waiting' });
    const at = `${ws}/issues/${waiting.id}`;
    const words = await request(at, {
      method: 'PATCH',
      actor: member,
      payload: { title: 'Clearer' },
    });
    expect(words.statusCode).toBe(200);
    for (const payload of [{ status: 'DONE' }, { assigneeId: member.id }, { position: 'a0' }]) {
      const refused = await request(at, { method: 'PATCH', actor: member, payload });
      expect(refused.statusCode).toBe(409);
      expect(refused.json().error).toBe('in_triage');
    }
  });
});

describe('deciding', () => {
  test('accepting puts it on the board, given to someone, and says so in the trail', async () => {
    const { workspace, member, bot, file, setTriage, board, inbox, decide } = await setUp();
    await setTriage(true);
    const waiting = await file(bot, { title: 'Waiting' });
    const accepted = await decide(waiting.id, 'accept', {
      priority: 'HIGH',
      assigneeId: member.id,
    });
    expect(accepted.statusCode).toBe(200);
    expect(accepted.json().issue).toMatchObject({
      key: waiting.key,
      status: 'TODO',
      priority: 'HIGH',
      assigneeId: member.id,
    });
    expect(await board()).toEqual(['Waiting']);
    expect((await inbox()).items).toEqual([]);

    const again = await decide(waiting.id, 'accept', {});
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('not_in_triage');

    const { ownerDb } = await getHarness();
    const events = await ownerDb
      .select({ type: auditEvents.eventType })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          like(auditEvents.eventType, 'issue.triage%'),
        ),
      );
    expect(events.map((event) => event.type)).toEqual(['issue.triage_accepted']);
  });

  test('two people accepting at once: one decides, the other is told', async () => {
    const { member, bot, file, setTriage, decide } = await setUp();
    await setTriage(true);
    const waiting = await file(bot, { title: 'Waiting' });
    const answers = await Promise.all([
      decide(waiting.id, 'accept', {}),
      decide(waiting.id, 'accept', {}, member),
    ]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([200, 409]);
  });

  test('an agent may read the inbox but not decide', async () => {
    const { bot, file, setTriage, decide, ws, project } = await setUp();
    await setTriage(true);
    const waiting = await file(bot, { title: 'Waiting' });
    const read = await request(`${ws}/projects/${project.id}/triage`, { headers: bot });
    expect(read.statusCode).toBe(200);
    expect((await decide(waiting.id, 'accept', {}, bot)).statusCode).toBe(403);
  });

  test('declining closes it with a reason kept on the issue, not copied to the trail', async () => {
    const { workspace, bot, file, setTriage, decide, board } = await setUp();
    await setTriage(true);
    const waiting = await file(bot, { title: 'Waiting' });
    expect((await decide(waiting.id, 'decline', { reason: 'x'.repeat(281) })).statusCode).toBe(400);
    const declined = await decide(waiting.id, 'decline', { reason: 'Not something we build' });
    expect(declined.json().issue.status).toBe('CANCELED');
    // Decided, it is an ordinary closed issue on the board again.
    expect(await board()).toEqual(['Waiting']);

    const { ownerDb } = await getHarness();
    const [row] = await ownerDb
      .select({ reason: issues.triageDeclinedReason })
      .from(issues)
      .where(eq(issues.id, waiting.id));
    expect(row!.reason).toBe('Not something we build');
    const trail = await ownerDb
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.eventType, 'issue.triage_declined'),
        ),
      );
    expect(trail).toHaveLength(1);
    expect(String(trail[0]!.payload)).not.toContain('Not something');
  });

  test('a copy points at its original: in the workspace, decided, and not itself', async () => {
    const { owner, bot, file, setTriage, decide } = await setUp();
    await setTriage(true);
    const original = await file(owner, { title: 'Login fails on Safari' });
    const copy = await file(bot, { title: 'Cannot log in with Safari' });
    const alsoWaiting = await file(bot, { title: 'Another' });

    const self = await decide(copy.id, 'duplicate', { duplicateOfId: copy.id });
    expect(self.json().error).toBe('bad_duplicate');
    const undecided = await decide(copy.id, 'duplicate', { duplicateOfId: alsoWaiting.id });
    expect(undecided.json().error).toBe('duplicate_in_triage');
    const elsewhere = await decide(copy.id, 'duplicate', {
      duplicateOfId: '00000000-0000-4000-8000-000000000000',
    });
    expect(elsewhere.json().error).toBe('bad_duplicate');

    const marked = await decide(copy.id, 'duplicate', { duplicateOfId: original.id });
    expect(marked.json().issue).toMatchObject({ status: 'CANCELED', duplicateOfId: original.id });
  });

  test('snoozed, it leaves the inbox’s view until then, and comes back when unsnoozed', async () => {
    const { ws, bot, file, setTriage, decide, inbox, owner } = await setUp();
    await setTriage(true);
    const waiting = await file(bot, { title: 'Later' });
    const past = new Date(Date.now() - DAY_MS).toISOString();
    const tooFar = new Date(Date.now() + 91 * DAY_MS).toISOString();
    expect((await decide(waiting.id, 'snooze', { until: past })).json().error).toBe('bad_snooze');
    expect((await decide(waiting.id, 'snooze', { until: tooFar })).json().error).toBe('bad_snooze');

    const until = new Date(Date.now() + 3 * DAY_MS).toISOString();
    expect((await decide(waiting.id, 'snooze', { until })).statusCode).toBe(200);
    expect(await inbox()).toEqual({ items: [], snoozed: 1, watcher: null });
    expect((await inbox('?snoozed=yes')).items.map((item) => item.title)).toEqual(['Later']);

    const woken = await request(`${ws}/issues/${waiting.id}/triage/snooze`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(woken.statusCode).toBe(204);
    expect((await inbox()).items.map((item) => item.title)).toEqual(['Later']);
  });
});

describe('rules for new issues', () => {
  test('see an issue from triage when it is accepted, not when it arrives', () => {
    expect(triggerOf('issue.created', { key: 'WEB-1' })).toBe('issue.created');
    expect(triggerOf('issue.created', { key: 'WEB-1', triage: true })).toBeNull();
    expect(triggerOf('issue.triage_accepted', { key: 'WEB-1' })).toBe('issue.created');
    expect(triggerOf('issue.triage_declined', { key: 'WEB-1' })).toBeNull();
  });
});

describe('finding the original', () => {
  // The fake model is shared by every suite: leave it as found.
  afterEach(() => setSuggestions([]));

  test('the model’s matches, kept to decided issues of the workspace, best first', async () => {
    const { owner, ws, bot, file, setTriage } = await setUp();
    await setTriage(true);
    const original = await file(owner, { title: 'Login fails on Safari' });
    const other = await file(owner, { title: 'Safari login is slow' });
    const copy = await file(bot, { title: 'Cannot log in with Safari' });
    const waitingToo = await file(bot, { title: 'Safari sign in broken' });
    setSuggestions([
      { id: waitingToo.id, title: 'Safari sign in broken', score: 0.9 },
      { id: copy.id, title: 'Cannot log in with Safari', score: 1 },
      { id: other.id, title: 'Safari login is slow', score: 0.5 },
      { id: original.id, title: 'Login fails on Safari', score: 0.8 },
    ]);
    const answer = await request(`${ws}/issues/${copy.id}/triage/similar`, { actor: owner });
    expect(answer.statusCode).toBe(200);
    expect(
      answer.json().matches.map((m: { key: string; score: number }) => [m.key, m.score]),
    ).toEqual([
      [original.key, 0.8],
      [other.key, 0.5],
    ]);
  });

  test('with the model away, the picker still finds issues by key or words', async () => {
    const { owner, ws, bot, file, setTriage } = await setUp();
    await setTriage(true);
    const original = await file(owner, { title: 'Login fails on Safari 100%' });
    const copy = await file(bot, { title: 'Cannot log in' });
    breakSuggestions();
    const modelAway = await request(`${ws}/issues/${copy.id}/triage/similar`, { actor: owner });
    expect(modelAway.json().matches).toEqual([]);

    const byKey = await request(
      `${ws}/issues/${copy.id}/triage/similar?q=${original.key.toLowerCase()}`,
      { actor: owner },
    );
    expect(byKey.json().matches.map((m: { id: string }) => m.id)).toEqual([original.id]);
    const byWords = await request(`${ws}/issues/${copy.id}/triage/similar?q=100%25`, {
      actor: owner,
    });
    expect(byWords.json().matches).toEqual([
      expect.objectContaining({ id: original.id, score: null, status: 'TODO' }),
    ]);
    const noWildcard = await request(`${ws}/issues/${copy.id}/triage/similar?q=%25`, {
      actor: owner,
    });
    expect(noWildcard.json().matches.map((m: { id: string }) => m.id)).toEqual([original.id]);
  });
});

describe('turning triage off', () => {
  test('puts whatever was waiting onto the board', async () => {
    const { bot, file, setTriage, board, inbox } = await setUp();
    await setTriage(true);
    await file(bot, { title: 'Was waiting' });
    expect(await board()).toEqual([]);
    expect((await setTriage(false)).statusCode).toBe(200);
    expect(await board()).toEqual(['Was waiting']);
    expect((await inbox()).items).toEqual([]);
  });
});

describe('telling whoever filed it', () => {
  async function runJobs() {
    const { workerDb } = await getHarness();
    await new Runner({ db: workerDb, handlers }).tick();
  }
  const notices = async (actor: Actor) =>
    (
      (await request('/notifications', { actor })).json().notifications as {
        kind: string;
        actorName: string | null;
        workspaceId: string | null;
        payload: Record<string, string>;
      }[]
    ).filter((item) => item.kind === 'triage_outcome');

  test('a person who shared an issue hears it was declined, and why, once', async () => {
    const { owner, member, file, setTriage, decide } = await setUp();
    await setTriage(true);
    const shared = await file(member, { title: 'Add a dark theme', triage: true });
    await decide(shared.id, 'decline', { reason: 'Already on the roadmap for spring' });
    await runJobs();
    await runJobs();

    const [notice, ...rest] = await notices(member);
    expect(rest).toEqual([]);
    expect(notice).toMatchObject({
      actorName: 'Owner',
      payload: {
        issueKey: shared.key,
        change: 'declined',
        body: 'Already on the roadmap for spring',
      },
    });
    expect(describeNotification(notice!)).toEqual({
      actor: 'Owner',
      did: 'declined',
      subject: shared.key,
      body: 'Already on the roadmap for spring',
    });
    expect(await notices(owner)).toEqual([]);
  });

  test('a copy names its original; an agent and the decider hear nothing', async () => {
    const { owner, member, bot, file, setTriage, decide } = await setUp();
    await setTriage(true);
    const original = await file(owner, { title: 'Login fails on Safari' });
    const shared = await file(member, { title: 'Safari login broken', triage: true });
    const fromBot = await file(bot, { title: 'From the bot' });
    const ownShare = await file(member, { title: 'My own', triage: true });
    await decide(shared.id, 'duplicate', { duplicateOfId: original.id });
    await decide(fromBot.id, 'accept', {});
    await decide(ownShare.id, 'accept', {}, member);
    await runJobs();

    const heard = await notices(member);
    expect(heard).toHaveLength(1);
    expect(describeNotification(heard[0]!)).toMatchObject({
      did: 'marked a copy',
      subject: shared.key,
      body: `A copy of ${original.key}`,
    });
    expect(notificationHref(heard[0]!)).toBe(
      `/workspaces/${heard[0]!.workspaceId}/issues/${shared.id}`,
    );
  });
});

describe('what only a person may do', () => {
  test('an agent cannot turn triage off to put what waits onto the board', async () => {
    const { ws, project, bot, file, setTriage, board } = await setUp();
    await setTriage(true);
    await file(bot, { title: 'Waiting' });
    const flipped = await request(`${ws}/projects/${project.id}`, {
      method: 'PATCH',
      headers: bot,
      payload: { triageEnabled: false },
    });
    expect(flipped.statusCode).toBe(403);
    expect(await board()).toEqual([]);
  });

  test('a part filed into triage is not listed among its parent’s parts until decided', async () => {
    const { owner, ws, bot, file, setTriage, decide } = await setUp();
    await setTriage(true);
    const parent = await file(owner, { title: 'Parent' });
    const part = await file(bot, { title: 'A part', parentId: parent.id });
    const parts = async () =>
      (await request(`${ws}/issues/${parent.id}`, { actor: owner })).json().issue.children as {
        id: string;
      }[];
    expect(await parts()).toEqual([]);
    await decide(part.id, 'accept', {});
    expect((await parts()).map((child) => child.id)).toEqual([part.id]);
  });
});

describe('a guest’s suggestion', () => {
  async function withGuest() {
    const setup = await setUp();
    const guest = await createActor('Guest');
    await addMember(setup.owner, setup.workspace.id, guest, 'GUEST');
    const suggest = (payload: Record<string, unknown>) =>
      request(`${setup.ws}/projects/${setup.project.id}/issues`, {
        method: 'POST',
        actor: guest,
        payload,
      });
    return { ...setup, guest, suggest };
  }

  test('is refused where triage is off, as a guest’s issue always was', async () => {
    const { suggest, board } = await withGuest();
    const refused = await suggest({ title: 'Please add dark mode' });
    expect(refused.statusCode).toBe(403);
    expect(await board()).toEqual([]);
  });

  test('waits in triage with its words alone, whatever else was asked', async () => {
    const { owner, guest, suggest, setTriage, board, inbox } = await withGuest();
    await setTriage(true);
    const made = await suggest({
      title: 'Please add dark mode',
      description: 'Bright at night.',
      status: 'DONE',
      priority: 'URGENT',
      assigneeId: owner.id,
      dueOn: '2026-12-25',
    });
    expect(made.statusCode).toBe(201);
    expect(made.json().issue).toMatchObject({
      status: 'TODO',
      priority: 'NONE',
      assigneeId: null,
      dueOn: null,
      description: 'Bright at night.',
    });
    expect(await board()).toEqual([]);
    const [waiting] = (await inbox()).items;
    expect(waiting).toMatchObject({ title: 'Please add dark mode', createdBy: { id: guest.id } });
  });

  test('a guest suggests a few a minute at most', async () => {
    const { suggest, setTriage } = await withGuest();
    await setTriage(true);
    const answers = [];
    for (let n = 0; n < 11; n++) answers.push((await suggest({ title: `Idea ${n}` })).statusCode);
    expect(answers.slice(0, 10).every((code) => code === 201)).toBe(true);
    expect(answers[10]).toBe(429);
  });

  test('a guest may suggest but never decide', async () => {
    const { guest, suggest, setTriage, decide } = await withGuest();
    await setTriage(true);
    const made = (await suggest({ title: 'Please add dark mode' })).json().issue as { id: string };
    expect((await decide(made.id, 'accept', {}, guest)).statusCode).toBe(403);
  });
});

describe('the triage rota', () => {
  async function runJobs() {
    const { workerDb } = await getHarness();
    await new Runner({ db: workerDb, handlers }).tick();
  }
  const arrivals = async (actor: Actor) =>
    (
      (await request('/notifications', { actor })).json().notifications as {
        kind: string;
        payload: Record<string, string>;
      }[]
    ).filter((item) => item.kind === 'triage_arrival');

  test('only people in the workspace may be on it, and only a person sets it', async () => {
    const { owner, member, ws, project, bot, setTriage } = await setUp();
    await setTriage(true);
    const at = `${ws}/projects/${project.id}`;
    const agentId = (await request(`${ws}/members`, { actor: owner }))
      .json()
      .members.find((m: { kind: string }) => m.kind === 'agent').userId as string;
    const withAgent = await request(at, {
      method: 'PATCH',
      actor: owner,
      payload: { triageRota: [member.id, agentId] },
    });
    expect(withAgent.json().error).toBe('bad_rota');
    const byBot = await request(at, {
      method: 'PATCH',
      headers: bot,
      payload: { triageRota: [member.id] },
    });
    expect(byBot.statusCode).toBe(403);
    const set = await request(at, {
      method: 'PATCH',
      actor: owner,
      payload: { triageRota: [member.id, owner.id, member.id] },
    });
    expect(set.json().project).toMatchObject({
      triageRota: [member.id, owner.id],
      triageRotaFrom: new Date().toISOString().slice(0, 10),
    });
  });

  test('whoever’s week it is is shown, and hears of each arrival once; the filer does not', async () => {
    const { owner, member, ws, project, bot, file, setTriage, inbox } = await setUp();
    await setTriage(true);
    await request(`${ws}/projects/${project.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { triageRota: [member.id, owner.id] },
    });
    expect((await inbox()).watcher).toEqual({ id: member.id, name: 'Member' });

    const arrived = await file(bot, { title: 'From the bot' });
    await file(member, { title: 'Shared by the watcher', triage: true });
    await runJobs();
    await runJobs();

    const heard = await arrivals(member);
    expect(heard).toHaveLength(1);
    expect(heard[0]!.payload).toMatchObject({ issueId: arrived.id, issueTitle: 'From the bot' });
    expect(await arrivals(owner)).toEqual([]);
  });
});

describe('who may watch and read triage', () => {
  test('a guest is not put on the rota, and does not read the inbox they suggest into', async () => {
    const { owner, workspace, ws, project, setTriage } = await setUp();
    await setTriage(true);
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    const rota = await request(`${ws}/projects/${project.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { triageRota: [guest.id] },
    });
    expect(rota.json().error).toBe('bad_rota');
    const read = await request(`${ws}/projects/${project.id}/triage`, { actor: guest });
    expect(read.statusCode).toBe(403);
  });
});

describe('triage on Insights', () => {
  test('decisions by kind, what waits and for how long, on each board that uses triage', async () => {
    const { owner, ws, bot, file, setTriage, decide } = await setUp();
    await setTriage(true);
    const one = await file(bot, { title: 'One' });
    const two = await file(bot, { title: 'Two' });
    await file(bot, { title: 'Three' });
    const original = await file(owner, { title: 'Original' });
    await decide(one.id, 'accept', {});
    await decide(two.id, 'duplicate', { duplicateOfId: original.id });

    const answer = (await request(`${ws}/insights/triage`, { actor: owner })).json();
    expect(answer).toMatchObject({ days: 30, minSample: 10 });
    expect(answer.projects).toEqual([
      expect.objectContaining({
        name: 'Web',
        accepted: 1,
        declined: 0,
        copies: 1,
        // Too few decisions for a fair middle.
        medianHours: null,
        waiting: 1,
      }),
    ]);
    expect(answer.projects[0].oldestWaitingHours).toBeGreaterThanOrEqual(0);
  });

  test('a board that never used triage is not listed', async () => {
    const { owner, ws } = await setUp();
    expect((await request(`${ws}/insights/triage`, { actor: owner })).json().projects).toEqual([]);
  });
});

describe('how often something is asked for', () => {
  test('an original lists the copies triage folded into it, from any board', async () => {
    const { owner, workspace, ws, bot, file, setTriage, decide } = await setUp();
    await setTriage(true);
    const original = await file(owner, { title: 'Dark theme' });
    const first = await file(bot, { title: 'Please add dark mode' });
    const second = await file(bot, { title: 'Night theme?' });
    await decide(first.id, 'duplicate', { duplicateOfId: original.id });
    await decide(second.id, 'duplicate', { duplicateOfId: original.id });
    const other = await createProject(owner, workspace.id, 'App');
    await request(`${ws}/projects/${other.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { triageEnabled: true },
    });
    const elsewhere = (
      await request(`${ws}/projects/${other.id}/issues`, {
        method: 'POST',
        headers: bot,
        payload: { title: 'Dark mode in the app' },
      })
    ).json().issue as { id: string; key: string };
    await decide(elsewhere.id, 'duplicate', { duplicateOfId: original.id });

    const read = (await request(`${ws}/issues/${original.id}`, { actor: owner })).json().issue;
    expect(read.copies.map((copy: { key: string }) => copy.key)).toEqual([
      first.key,
      second.key,
      elsewhere.key,
    ]);
    expect(elsewhere.key.startsWith('APP-')).toBe(true);
  });
});
