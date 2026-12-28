import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, decisions, users, webhookDeliveries } from '@robis/database';
import { runDecisionRevisitScan } from '@robis/worker/decision-revisit';
import { and, eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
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
 * Decisions (A1-A5, B4-B5): proposed by members and agents, decided by the
 * owner or an admin and never an agent, words fixed once decided and
 * checked against the audit trail, numbered without gaps, sources hidden
 * from readers who cannot read them, replaced by supersede or reverse,
 * followed, told on their revisit day, and carried in the webhooks and
 * the account copy.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Summary = { id: string; number: number; key: string; title: string; status: string };
type Detail = {
  decision: Summary & {
    ownerId: string | null;
    replaces: { id: string; how: string } | null;
    replacedBy: { id: string } | null;
  };
  options: { label: string; chosen: boolean; reason: string | null }[];
  sources: { kind: string; state: string; refId: string | null; title: string | null }[];
  history: { eventType: string }[];
  verification: { state: string; event: { id: string; seq: number } | null };
  following: boolean;
  may: { edit: boolean; decide: boolean; supersede: boolean };
};

async function team() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const ana = await createActor('Ana');
  const bo = await createActor('Bo');
  const guest = await createActor('Guest');
  await addMember(owner, workspace.id, ana, 'MEMBER');
  await addMember(owner, workspace.id, bo, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const ws = `/workspaces/${workspace.id}`;
  return { owner, workspace, ana, bo, guest, ws };
}

const propose = (actor: Actor, ws: string, payload: object) =>
  request(`${ws}/decisions`, { method: 'POST', actor, payload });

const words = (ownerId: string, extra: object = {}) => ({
  title: 'Ship on Fridays',
  statement: 'We ship on Fridays',
  rationale: 'Fewer clashes with planning',
  confidence: 'medium',
  ownerId,
  options: [
    { label: 'Friday', chosen: true, reason: 'Quiet day' },
    { label: 'Monday', chosen: false, reason: 'Too soon after the weekend' },
  ],
  ...extra,
});

async function proposed(actor: Actor, ws: string, ownerId: string, extra: object = {}) {
  const made = await propose(actor, ws, words(ownerId, extra));
  expect(made.statusCode).toBe(201);
  return made.json() as Detail;
}

const decide = (actor: Actor, ws: string, id: string) =>
  request(`${ws}/decisions/${id}/decide`, { method: 'POST', actor });

async function decisionAudits(workspaceId: string, entityId: string) {
  const { ownerDb } = await getHarness();
  return ownerDb
    .select()
    .from(auditEvents)
    .where(and(eq(auditEvents.workspaceId, workspaceId), eq(auditEvents.entityId, entityId)));
}

async function createAgent(admin: Actor, workspaceId: string) {
  const made = await request(`/workspaces/${workspaceId}/agents`, {
    method: 'POST',
    actor: admin,
    payload: { name: 'Note taker', role: 'MEMBER' },
  });
  expect(made.statusCode).toBe(201);
  return made.json().token.secret as string;
}

describe('proposing and reading', () => {
  test('a member proposes; it is DEC-1, proposed, with its options and a proposed event', async () => {
    const { ana, workspace, ws } = await team();
    const detail = await proposed(ana, ws, ana.id);
    expect(detail.decision).toMatchObject({ number: 1, key: 'DEC-1', status: 'proposed' });
    expect(detail.options.map((o) => [o.label, o.chosen])).toEqual([
      ['Friday', true],
      ['Monday', false],
    ]);
    expect(detail.verification).toEqual({ state: 'proposed', event: null });
    expect(detail.following).toBe(true);

    const [event] = (await decisionAudits(workspace.id, detail.decision.id)).filter(
      (row) => row.eventType === 'decision.proposed',
    );
    expect(event).toBeDefined();
    const payload = JSON.parse(event!.payload as unknown as string);
    expect(payload).toMatchObject({ number: 1, key: 'DEC-1' });
    // The owner's name sits in the erasable personal fields, not in the payload.
    expect(JSON.stringify(payload)).not.toContain(ana.name);
    expect(event!.personalSubjectId).toBe(ana.id);

    const listed = await request(`${ws}/decisions`, { actor: ana });
    expect(listed.json().decisions.map((d: Summary) => d.key)).toEqual(['DEC-1']);
    const byKey = await request(`${ws}/decision-keys/dec-1`, { actor: ana });
    expect(byKey.json().decision.id).toBe(detail.decision.id);
  });

  test('search finds a decision by its reasons', async () => {
    const { ana, ws } = await team();
    await proposed(ana, ws, ana.id);
    await proposed(ana, ws, ana.id, {
      title: 'Use one database',
      statement: 'Postgres only',
      rationale: 'One thing to back up',
    });
    const found = await request(`${ws}/decisions?q=${encodeURIComponent('planning')}`, {
      actor: ana,
    });
    expect(found.json().decisions.map((d: Summary) => d.title)).toEqual(['Ship on Fridays']);
  });

  test('a stranger is told nothing; a guest reads but cannot propose', async () => {
    const { ana, guest, ws } = await team();
    const detail = await proposed(ana, ws, ana.id);
    const stranger = await createActor('Stranger');
    expect((await request(`${ws}/decisions`, { actor: stranger })).statusCode).toBe(404);
    expect(
      (await request(`${ws}/decisions/${detail.decision.id}`, { actor: stranger })).statusCode,
    ).toBe(404);

    expect(
      (await request(`${ws}/decisions/${detail.decision.id}`, { actor: guest })).statusCode,
    ).toBe(200);
    expect((await propose(guest, ws, words(guest.id))).statusCode).toBe(403);
  });

  test('an owner must be a person in the workspace', async () => {
    const { ana, ws } = await team();
    const stranger = await createActor('Stranger');
    const made = await propose(ana, ws, words(stranger.id));
    expect(made.statusCode).toBe(400);
  });
});

describe('numbering', () => {
  test('stays gapless under concurrent proposals', async () => {
    const { ana, bo, ws } = await team();
    const made = await Promise.all(
      Array.from({ length: 8 }, (_, n) =>
        propose(n % 2 ? ana : bo, ws, words(ana.id, { title: `Decision ${n}` })),
      ),
    );
    for (const response of made) expect(response.statusCode).toBe(201);
    const numbers = made.map((r) => (r.json() as Detail).decision.number).sort((a, b) => a - b);
    expect(numbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe('deciding', () => {
  test('only the owner or an admin decides; then its words are fixed and verified', async () => {
    const { owner, ana, bo, workspace, ws } = await team();
    const detail = await proposed(bo, ws, ana.id);
    const id = detail.decision.id;

    // Bo proposed it, but Ana owns it: he can neither decide it nor take it over to.
    expect((await decide(bo, ws, id)).statusCode).toBe(403);
    const takeOver = await request(`${ws}/decisions/${id}`, {
      method: 'PATCH',
      actor: bo,
      payload: { ownerId: bo.id },
    });
    expect(takeOver.statusCode).toBe(403);
    const decided = await decide(ana, ws, id);
    expect(decided.statusCode).toBe(200);
    expect((decided.json() as Detail).decision.status).toBe('decided');
    expect((decided.json() as Detail).verification.state).toBe('intact');
    expect((await decide(owner, ws, id)).statusCode).toBe(409);

    const edit = await request(`${ws}/decisions/${id}`, {
      method: 'PATCH',
      actor: ana,
      payload: { statement: 'We ship on Thursdays' },
    });
    expect(edit.statusCode).toBe(409);
    // Who owns it and when to look again may still change.
    const moved = await request(`${ws}/decisions/${id}`, {
      method: 'PATCH',
      actor: ana,
      payload: { ownerId: bo.id, revisitOn: '2027-03-01' },
    });
    expect(moved.statusCode).toBe(200);

    const [event] = (await decisionAudits(workspace.id, id)).filter(
      (row) => row.eventType === 'decision.decided',
    );
    expect(JSON.parse(event!.payload as unknown as string).contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  test('an admin decides a decision someone else owns', async () => {
    const { owner, ana, ws } = await team();
    const detail = await proposed(ana, ws, ana.id);
    expect((await decide(owner, ws, detail.decision.id)).statusCode).toBe(200);
  });

  test('an agent proposes, and is refused when it decides', async () => {
    const { owner, ana, workspace, ws } = await team();
    const secret = await createAgent(owner, workspace.id);
    const headers = { authorization: `Bearer ${secret}` };
    const made = await request(`${ws}/decisions`, {
      method: 'POST',
      headers,
      payload: words(ana.id),
    });
    expect(made.statusCode).toBe(201);
    const id = (made.json() as Detail).decision.id;
    expect((made.json() as Detail).decision.status).toBe('proposed');
    const refused = await request(`${ws}/decisions/${id}/decide`, { method: 'POST', headers });
    expect(refused.statusCode).toBe(403);
    expect((await decide(ana, ws, id)).statusCode).toBe(200);
    const superseding = await request(`${ws}/decisions/${id}/supersede`, {
      method: 'POST',
      headers,
      payload: words(ana.id, { title: 'Ship on Thursdays' }),
    });
    expect(superseding.statusCode).toBe(403);
  });

  test('words changed behind the app’s back are caught, naming the decided event', async () => {
    const { ana, workspace, ws } = await team();
    const detail = await proposed(ana, ws, ana.id);
    const id = detail.decision.id;
    await decide(ana, ws, id);
    const [event] = (await decisionAudits(workspace.id, id)).filter(
      (row) => row.eventType === 'decision.decided',
    );

    const { ownerDb } = await getHarness();
    await ownerDb
      .update(decisions)
      .set({ statement: 'We never ship on Fridays' })
      .where(eq(decisions.id, id));

    const verified = await request(`${ws}/decisions/${id}/verify`, { actor: ana });
    expect(verified.statusCode).toBe(200);
    expect(verified.json()).toMatchObject({
      state: 'changed',
      event: { id: event!.id, seq: Number(event!.seq) },
    });
  });
});

describe('sources', () => {
  test('an issue shows to readers; a draft document is hidden from all but its writer', async () => {
    const { owner, ana, bo, workspace, ws } = await team();
    const project = await createProject(owner, workspace.id);
    const issue = (
      await request(`${ws}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: ana,
        payload: { title: 'Release train' },
      })
    ).json().issue as { id: string; key: string };
    const draft = (
      await request(`${ws}/documents`, {
        method: 'POST',
        actor: ana,
        payload: { title: 'Secret plan', draft: true },
      })
    ).json().document as { id: string };

    const detail = await proposed(ana, ws, ana.id, {
      sources: [
        { kind: 'issue', refId: issue.id },
        { kind: 'document', refId: draft.id },
      ],
    });
    const states = (sources: Detail['sources']) =>
      sources.map((s) => [s.kind, s.state]).sort(([a], [b]) => String(a).localeCompare(String(b)));
    expect(states(detail.sources)).toEqual([
      ['document', 'shown'],
      ['issue', 'shown'],
    ]);

    const asBo = (
      await request(`${ws}/decisions/${detail.decision.id}/sources`, { actor: bo })
    ).json().sources as Detail['sources'];
    expect(states(asBo)).toEqual([
      ['document', 'hidden'],
      ['issue', 'shown'],
    ]);
    const hidden = asBo.find((s) => s.kind === 'document')!;
    expect(hidden.refId).toBeNull();
    expect(hidden.title).toBeNull();
    expect(JSON.stringify(asBo)).not.toContain('Secret plan');

    // Bo cannot name Ana's draft as a source: to him it is not there.
    const added = await request(`${ws}/decisions/${detail.decision.id}/sources`, {
      method: 'POST',
      actor: bo,
      payload: { kind: 'document', refId: draft.id },
    });
    expect(added.statusCode).toBe(404);

    const linked = await request(`${ws}/decisions-linked?kind=issue&refId=${issue.id}`, {
      actor: bo,
    });
    expect(linked.json().decisions.map((d: Summary) => d.id)).toEqual([detail.decision.id]);
  });

  test('something from another workspace is not a source', async () => {
    const { ana, ws } = await team();
    const elsewhere = await createActor('Elsewhere');
    const other = await createWorkspace(elsewhere, 'Other');
    const project = await createProject(elsewhere, other.id);
    const issue = (
      await request(`/workspaces/${other.id}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: elsewhere,
        payload: { title: 'Not yours' },
      })
    ).json().issue as { id: string };
    const made = await propose(
      ana,
      ws,
      words(ana.id, { sources: [{ kind: 'issue', refId: issue.id }] }),
    );
    expect(made.statusCode).toBe(404);
  });
});

describe('recorded from a meeting’s notes', () => {
  const meetingIn = async (actor: Actor, workspaceId: string, title: string) => {
    const made = await request(`/workspaces/${workspaceId}/meetings`, {
      method: 'POST',
      actor,
      payload: { title, startsAt: new Date(Date.now() + 3_600_000).toISOString() },
    });
    expect(made.statusCode).toBe(201);
    return made.json().meeting as { id: string };
  };

  test('it carries the meeting as its source, with an event, and the meeting lists it', async () => {
    const { owner, ana, bo, workspace, ws } = await team();
    const meeting = await meetingIn(owner, workspace.id, 'Sprint review');
    const other = await meetingIn(owner, workspace.id, 'Standup');
    const detail = await proposed(ana, ws, ana.id, {
      sources: [{ kind: 'meeting', refId: meeting.id }],
    });
    expect(detail.sources).toEqual([
      expect.objectContaining({
        kind: 'meeting',
        state: 'shown',
        refId: meeting.id,
        title: 'Sprint review',
      }),
    ]);
    const added = (await decisionAudits(workspace.id, detail.decision.id)).find(
      (row) => row.eventType === 'decision.source_added',
    );
    expect(JSON.parse(added!.payload as unknown as string)).toMatchObject({ kind: 'meeting' });

    const linked = (refId: string, actor: Actor = bo) =>
      request(`${ws}/decisions-linked?kind=meeting&refId=${refId}`, { actor });
    expect((await linked(meeting.id)).json().decisions.map((d: Summary) => d.key)).toEqual([
      detail.decision.key,
    ]);
    expect((await linked(other.id)).json().decisions).toEqual([]);
  });

  test('another workspace’s meeting is not a source, and lists none of these', async () => {
    const { owner, ana, workspace, ws } = await team();
    const mine = await meetingIn(owner, workspace.id, 'Ours');
    await proposed(ana, ws, ana.id, { sources: [{ kind: 'meeting', refId: mine.id }] });
    const elsewhere = await createActor('Elsewhere');
    const otherWorkspace = await createWorkspace(elsewhere, 'Other');
    const theirs = await meetingIn(elsewhere, otherWorkspace.id, 'Theirs');

    const made = await propose(
      ana,
      ws,
      words(ana.id, { sources: [{ kind: 'meeting', refId: theirs.id }] }),
    );
    expect(made.statusCode).toBe(404);
    // Asked in their own workspace about our meeting, they are told of nothing.
    const asked = await request(
      `/workspaces/${otherWorkspace.id}/decisions-linked?kind=meeting&refId=${mine.id}`,
      { actor: elsewhere },
    );
    expect(asked.json().decisions).toEqual([]);
    const ours = await request(`${ws}/decisions-linked?kind=meeting&refId=${theirs.id}`, {
      actor: ana,
    });
    expect(ours.json().decisions).toEqual([]);
  });

  test('a board named for decisions is not keyed DEC, so its issues never read as decisions', async () => {
    const { owner, workspace, ws } = await team();
    const derived = await createProject(owner, workspace.id, 'Decisions');
    expect(derived.key).toBe('DEC2');
    const asked = await request(`${ws}/projects`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Choices', key: 'DEC' },
    });
    expect(asked.statusCode).toBe(400);
  });

  test('a guest cannot record one from a meeting', async () => {
    const { owner, guest, workspace, ws } = await team();
    const meeting = await meetingIn(owner, workspace.id, 'Review');
    const made = await propose(
      guest,
      ws,
      words(guest.id, { sources: [{ kind: 'meeting', refId: meeting.id }] }),
    );
    expect(made.statusCode).toBe(403);
  });
});

describe('superseding and reversing', () => {
  test('the old one stands until the new one is decided; then followers hear', async () => {
    const { ana, bo, ws } = await team();
    const first = await proposed(ana, ws, ana.id);
    await decide(ana, ws, first.decision.id);
    const follow = await request(`${ws}/decisions/${first.decision.id}/follow`, {
      method: 'PUT',
      actor: bo,
      payload: { following: true },
    });
    expect(follow.json() as unknown).toEqual({ following: true });

    const next = await request(`${ws}/decisions/${first.decision.id}/reverse`, {
      method: 'POST',
      actor: ana,
      payload: words(ana.id, { title: 'Ship any day', statement: 'We ship when ready' }),
    });
    expect(next.statusCode).toBe(201);
    const second = next.json() as Detail;
    expect(second.decision.replaces).toMatchObject({ id: first.decision.id, how: 'reverse' });
    const stillStanding = await request(`${ws}/decisions/${first.decision.id}`, { actor: ana });
    expect((stillStanding.json() as Detail).decision.status).toBe('decided');

    expect((await decide(ana, ws, second.decision.id)).statusCode).toBe(200);
    const replaced = (
      await request(`${ws}/decisions/${first.decision.id}`, { actor: ana })
    ).json() as Detail;
    expect(replaced.decision.status).toBe('reversed');
    expect(replaced.decision.replacedBy?.id).toBe(second.decision.id);
    // Its words are untouched, so it still verifies.
    expect(replaced.verification.state).toBe('intact');

    const notices = (await request('/notifications', { actor: bo })).json().notifications as {
      kind: string;
      payload: { decisionId: string; change: string };
    }[];
    const told = notices.filter((n) => n.kind === 'decision_replaced');
    expect(told).toHaveLength(1);
    expect(told[0]!.payload).toMatchObject({ decisionId: first.decision.id, change: 'reversed' });

    // A replaced decision cannot be replaced again.
    const again = await request(`${ws}/decisions/${first.decision.id}/supersede`, {
      method: 'POST',
      actor: ana,
      payload: words(ana.id),
    });
    expect(again.statusCode).toBe(409);
  });

  test('a proposed decision cannot be superseded', async () => {
    const { ana, ws } = await team();
    const first = await proposed(ana, ws, ana.id);
    const tried = await request(`${ws}/decisions/${first.decision.id}/supersede`, {
      method: 'POST',
      actor: ana,
      payload: words(ana.id),
    });
    expect(tried.statusCode).toBe(409);
  });
});

describe('revisit days', () => {
  test('the owner hears on the day, once, from nine on their clock', async () => {
    const { ana, ws } = await team();
    const detail = await proposed(ana, ws, ana.id, { revisitOn: '2026-12-28' });
    await decide(ana, ws, detail.decision.id);
    const { ownerDb, workerDb } = await getHarness();
    await ownerDb.update(users).set({ localTimeZone: 'Europe/Madrid' }).where(eq(users.id, ana.id));

    const told = async () =>
      (
        (await request('/notifications', { actor: ana })).json().notifications as { kind: string }[]
      ).filter((n) => n.kind === 'decision_revisit');
    // 07:30 UTC is 08:30 in Madrid: not yet.
    await runDecisionRevisitScan(workerDb, new Date('2026-12-28T07:30:00Z'));
    expect(await told()).toHaveLength(0);
    await runDecisionRevisitScan(workerDb, new Date('2026-12-28T08:30:00Z'));
    await runDecisionRevisitScan(workerDb, new Date('2026-12-28T12:00:00Z'));
    expect(await told()).toHaveLength(1);

    const mine = await request('/decisions/revisit', { actor: ana });
    expect(mine.json().decisions.map((d: Summary) => d.id)).toEqual([detail.decision.id]);
  });
});

describe('webhooks and the account copy', () => {
  test('decision events are queued for a webhook that asks for them', async () => {
    const { owner, ana, workspace, ws } = await team();
    const hook = await request(`${ws}/webhooks`, {
      method: 'POST',
      actor: owner,
      payload: { url: 'https://hooks.example.com/robis', events: ['decision.decided'] },
    });
    expect(hook.statusCode).toBe(201);
    const detail = await proposed(ana, ws, ana.id);
    await decide(ana, ws, detail.decision.id);
    const { ownerDb } = await getHarness();
    const queued = await ownerDb
      .select()
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.webhookId, hook.json().webhook.id));
    expect(queued.map((row) => row.eventType)).toEqual(['decision.decided']);
    expect(queued[0]!.workspaceId).toBe(workspace.id);
  });

  test('the decisions a person follows are in their account copy', async () => {
    const { ana, workspace, ws } = await team();
    await proposed(ana, ws, ana.id);
    const copy = await request('/me/export', {
      method: 'POST',
      actor: ana,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(copy.statusCode).toBe(200);
    expect(copy.json().decisionFollows).toEqual([
      { workspace: workspace.name, key: 'DEC-1', decision: 'Ship on Fridays' },
    ]);
  });
});
