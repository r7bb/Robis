import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { auditEvents, decisionDissents } from '@robis/database';
import {
  contracts,
  DECISION_DISSENT_MAX,
  DECISION_DISSENT_PER_PERSON,
  dissentContent,
} from '@robis/shared';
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
import { bearer, privateBoardWorld } from './private-board-fixture.ts';

/**
 * Recorded dissent (X1): anyone who reads a decision records an objection
 * or a concern on it, a guest included, never an agent or the course's
 * observer. It never blocks the decision, is committed to in the audit
 * trail by a hash of its words, is shown in the decision's history and
 * first on its page, and can never be edited or taken back. A stranger,
 * and someone off the decision's private board, get a 404.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Dissent = {
  id: string;
  kind: string;
  body: string;
  authorId: string | null;
  authorName: string | null;
};
type Detail = {
  decision: { id: string; status: string };
  dissent: Dissent[];
  history: { eventType: string }[];
  may: { dissent: boolean; decide: boolean };
};

async function team() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const ana = await createActor('Ana');
  const guest = await createActor('Guest');
  await addMember(owner, workspace.id, ana, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  return { owner, workspace, ana, guest, ws: `/workspaces/${workspace.id}` };
}

async function proposed(actor: Actor, ws: string, extra: object = {}) {
  const made = await request(`${ws}/decisions`, {
    method: 'POST',
    actor,
    payload: { title: 'Ship on Fridays', statement: 'We ship on Fridays', ...extra },
  });
  expect(made.statusCode).toBe(201);
  return made.json() as Detail;
}

const dissent = (
  ws: string,
  decisionId: string,
  payload: object,
  who: { actor?: Actor; headers?: Record<string, string> },
) => request(`${ws}/decisions/${decisionId}/dissent`, { method: 'POST', payload, ...who });

const read = async (actor: Actor, ws: string, id: string) =>
  (await request(`${ws}/decisions/${id}`, { actor })).json() as Detail;

describe('recording dissent', () => {
  test('a member records a concern: shown on the decision, in its history, and hashed in the trail', async () => {
    const { owner, ana, workspace, ws } = await team();
    const { decision } = await proposed(owner, ws, { ownerId: owner.id });
    const words = 'We lose the weekend if a release breaks';
    const made = await dissent(
      ws,
      decision.id,
      { kind: 'concern', body: `  ${words}  ` },
      { actor: ana },
    );
    expect(made.statusCode).toBe(201);
    expect(made.json().dissent).toEqual([
      expect.objectContaining({
        kind: 'concern',
        body: words,
        authorId: ana.id,
        authorName: ana.name,
      }),
    ]);

    const detail = await read(owner, ws, decision.id);
    expect(detail.dissent.map((d) => [d.kind, d.body])).toEqual([['concern', words]]);
    expect(detail.history.map((h) => h.eventType)).toContain('decision.dissent_added');

    const { ownerDb } = await getHarness();
    const [event] = await ownerDb
      .select()
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.eventType, 'decision.dissent_added'),
        ),
      );
    const payload = JSON.parse(event!.payload as unknown as string);
    expect(payload).toMatchObject({ number: 1, key: 'DEC-1', kind: 'concern' });
    // The words stay on the row; the trail commits to them by their hash.
    expect(payload.contentHash).toBe(
      createHash('sha256')
        .update(dissentContent({ kind: 'concern', body: words }))
        .digest('hex'),
    );
    expect(JSON.stringify(event)).not.toContain(words);
    expect(event!.entityType).toBe('decision');
    expect(event!.entityId).toBe(decision.id);
  });

  test('it never blocks the decision: its owner still decides it, and dissent can follow', async () => {
    const { owner, ana, ws } = await team();
    const { decision } = await proposed(owner, ws, { ownerId: owner.id });
    expect(
      (await dissent(ws, decision.id, { kind: 'objection', body: 'Too risky' }, { actor: ana }))
        .statusCode,
    ).toBe(201);
    const decided = await request(`${ws}/decisions/${decision.id}/decide`, {
      method: 'POST',
      actor: owner,
    });
    expect(decided.statusCode).toBe(200);
    expect(decided.json().decision.status).toBe('decided');
    const after = await dissent(
      ws,
      decision.id,
      { kind: 'concern', body: 'Watch the first release' },
      { actor: owner },
    );
    expect(after.statusCode).toBe(201);
    expect(after.json().dissent.map((d: Dissent) => d.kind)).toEqual(['objection', 'concern']);
  });

  test('a guest may; an agent and the course observer may not', async () => {
    const { owner, guest, workspace, ws } = await team();
    const { decision } = await proposed(owner, ws);
    expect((await read(guest, ws, decision.id)).may.dissent).toBe(true);
    expect(
      (await dissent(ws, decision.id, { kind: 'concern', body: 'From outside' }, { actor: guest }))
        .statusCode,
    ).toBe(201);

    const agent = await request(`${ws}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Minutes bot', role: 'MEMBER' },
    });
    const headers = { authorization: `Bearer ${agent.json().token.secret}` };
    const byAgent = await dissent(
      ws,
      decision.id,
      { kind: 'objection', body: 'Beep' },
      { headers },
    );
    expect(byAgent.statusCode).toBe(403);

    const observer = await createActor('Observer');
    await addMember(owner, workspace.id, observer, 'GUEST');
    const course = await request(`${ws}/course`, {
      method: 'PUT',
      actor: owner,
      payload: { on: true, timeZone: 'Europe/London' },
    });
    expect(course.statusCode).toBe(200);
    const made = await request(`${ws}/course/observers/${observer.id}`, {
      method: 'PUT',
      actor: owner,
      payload: { observer: true },
    });
    expect(made.statusCode).toBe(200);
    const seen = await read(observer, ws, decision.id);
    expect(seen.may.dissent).toBe(false);
    // The observer reads what was said, without who said it, and adds nothing to it.
    expect(seen.dissent).toEqual([
      expect.objectContaining({
        body: 'From outside',
        authorId: null,
        authorName: null,
        authorHidden: true,
      }),
    ]);
    const byObserver = await dissent(
      ws,
      decision.id,
      { kind: 'concern', body: 'As the tutor' },
      { actor: observer },
    );
    expect(byObserver.statusCode).toBe(403);
    const { ownerDb } = await getHarness();
    expect(await ownerDb.select().from(decisionDissents)).toHaveLength(1);
  });

  test('a stranger and someone off its private board get a 404; its people may', async () => {
    const world = await privateBoardWorld();
    const ws = `/workspaces/${world.workspace.id}`;
    const { decision } = await proposed(world.insiders.insider, ws, { projectId: world.board.id });
    const stranger = await createActor('Stranger');
    for (const actor of [
      stranger,
      world.outsiders.admin,
      world.outsiders.member,
      world.outsiders.guest,
    ]) {
      const refused = await dissent(ws, decision.id, { kind: 'concern', body: 'Hm' }, { actor });
      expect(refused.statusCode).toBe(404);
    }
    const byOutsideAgent = await dissent(
      ws,
      decision.id,
      { kind: 'concern', body: 'Hm' },
      { headers: bearer(world.agent) },
    );
    expect(byOutsideAgent.statusCode).toBe(404);
    const inside = await dissent(
      ws,
      decision.id,
      { kind: 'concern', body: 'Inside view' },
      { actor: world.insiders.insideGuest },
    );
    expect(inside.statusCode).toBe(201);
    // Nobody off the board reads it in the activity feed either.
    const feed = await request(`${ws}/activity`, { actor: world.outsiders.member });
    expect(JSON.stringify(feed.json())).not.toContain('decision.dissent_added');
  });

  test('words are checked: blank, too long, control characters and an unknown kind are refused', async () => {
    const { owner, ws } = await team();
    const { decision } = await proposed(owner, ws);
    for (const payload of [
      { kind: 'concern', body: '   ' },
      { kind: 'concern', body: 'x'.repeat(DECISION_DISSENT_MAX + 1) },
      { kind: 'concern', body: 'bell\u0007here' },
      { kind: 'concern', body: 'nul\u0000here' },
      { kind: 'veto', body: 'No' },
      { body: 'No kind' },
    ]) {
      const refused = await dissent(ws, decision.id, payload, { actor: owner });
      expect(refused.statusCode).toBe(400);
    }
    // A line break is words, not a control character.
    const lines = await dissent(
      ws,
      decision.id,
      { kind: 'concern', body: 'one\ntwo' },
      { actor: owner },
    );
    expect(lines.statusCode).toBe(201);
  });

  test('a replaced decision takes no more; one person has a limit per decision', async () => {
    const { owner, ana, ws } = await team();
    const { decision } = await proposed(owner, ws, { ownerId: owner.id });
    await request(`${ws}/decisions/${decision.id}/decide`, { method: 'POST', actor: owner });
    for (let i = 0; i < DECISION_DISSENT_PER_PERSON; i++) {
      const made = await dissent(
        ws,
        decision.id,
        { kind: 'concern', body: `Note ${i}` },
        { actor: ana },
      );
      expect(made.statusCode).toBe(201);
    }
    const over = await dissent(
      ws,
      decision.id,
      { kind: 'concern', body: 'One more' },
      { actor: ana },
    );
    expect(over.statusCode).toBe(409);
    expect(over.json().error).toBe('dissent_limit');

    const next = await request(`${ws}/decisions/${decision.id}/supersede`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Ship on Thursdays', statement: 'We ship on Thursdays', ownerId: owner.id },
    });
    expect(next.statusCode).toBe(201);
    await request(`${ws}/decisions/${next.json().decision.id}/decide`, {
      method: 'POST',
      actor: owner,
    });
    expect((await read(owner, ws, decision.id)).may.dissent).toBe(false);
    const late = await dissent(
      ws,
      decision.id,
      { kind: 'objection', body: 'Too late' },
      { actor: owner },
    );
    expect(late.statusCode).toBe(409);
    expect(late.json().error).toBe('decision_replaced');
    // What was recorded on it stays, first to read when it is looked at again.
    expect((await read(owner, ws, decision.id)).dissent).toHaveLength(DECISION_DISSENT_PER_PERSON);
  });
});

describe('dissent stands as written', () => {
  test('there is no route that edits or removes it, and the decision’s edit leaves it alone', async () => {
    const { owner, ana, ws } = await team();
    const { decision } = await proposed(owner, ws, { ownerId: owner.id });
    const made = await dissent(
      ws,
      decision.id,
      { kind: 'objection', body: 'As written' },
      { actor: ana },
    );
    const [entry] = made.json().dissent as Dissent[];

    // The only contract that names dissent is the one that records it.
    const named = Object.entries(contracts).filter(([name, c]) =>
      `${name} ${c.path}`.toLowerCase().includes('dissent'),
    );
    expect(named.map(([name, c]) => [name, c.method])).toEqual([['decisions.dissent', 'POST']]);

    const base = `${ws}/decisions/${decision.id}/dissent`;
    for (const [method, url] of [
      ['PATCH', base],
      ['PUT', base],
      ['DELETE', base],
      ['PATCH', `${base}/${entry!.id}`],
      ['PUT', `${base}/${entry!.id}`],
      ['DELETE', `${base}/${entry!.id}`],
    ] as const) {
      for (const actor of [ana, owner]) {
        const tried = await request(url, {
          method,
          actor,
          payload: { kind: 'concern', body: 'Changed' },
        });
        expect(tried.statusCode).toBe(404);
      }
    }
    // Editing the proposed decision's words takes nothing called dissent.
    const edited = await request(`${ws}/decisions/${decision.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { title: 'Ship on Fridays, carefully', dissent: [] },
    });
    expect(edited.statusCode).toBe(200);

    const { ownerDb } = await getHarness();
    const rows = await ownerDb.select().from(decisionDissents);
    expect(rows.map((row) => [row.kind, row.body, row.authorId])).toEqual([
      ['objection', 'As written', ana.id],
    ]);
    expect((await read(owner, ws, decision.id)).dissent.map((d) => d.body)).toEqual(['As written']);
  });
});
