import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents } from '@robis/database';
import { and, eq } from 'drizzle-orm';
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
 * Retrospectives: one per cycle or milestone of a board, three columns of
 * cards, a +1 once per person, any card made an issue or a decision
 * through their own write paths, closed to read only, kept to their
 * workspace and board, read but never written by a guest, and never
 * shown to a course team's observer.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Card = {
  id: string;
  column: string;
  body: string;
  authorName: string | null;
  votes: number;
  votedByMe: boolean;
  issue: { id: string; key: string } | null;
  decision: { id: string; key: string } | null;
};
type Detail = {
  retro: {
    id: string;
    subjectKind: string;
    subjectName: string;
    closedAt: string | null;
    cards: number;
  };
  cards: Card[];
  may: { write: boolean; close: boolean; makeIssue: boolean; makeDecision: boolean };
};

async function team() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const ana = await createActor('Ana');
  const guest = await createActor('Guest');
  await addMember(owner, workspace.id, ana, 'MEMBER');
  await addMember(owner, workspace.id, guest, 'GUEST');
  const project = await createProject(owner, workspace.id);
  const ws = `/workspaces/${workspace.id}`;
  const cycle = (
    await request(`${ws}/projects/${project.id}/cycles`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Cycle 1', startsOn: '2026-12-01', endsOn: '2026-12-14', timeZone: 'UTC' },
    })
  ).json().cycle as { id: string };
  const milestone = (
    await request(`${ws}/projects/${project.id}/milestones`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Beta' },
    })
  ).json().milestone as { id: string };
  return { owner, ana, guest, workspace, project, ws, cycle, milestone };
}

const start = (actor: Actor, ws: string, projectId: string, subject: object) =>
  request(`${ws}/projects/${projectId}/retros`, { method: 'POST', actor, payload: subject });

async function started(actor: Actor, ws: string, projectId: string, subject: object) {
  const made = await start(actor, ws, projectId, subject);
  expect(made.statusCode).toBe(201);
  return made.json() as Detail;
}

const addCard = (actor: Actor, ws: string, retroId: string, column: string, body: string) =>
  request(`${ws}/retros/${retroId}/cards`, { method: 'POST', actor, payload: { column, body } });

const vote = (actor: Actor, ws: string, retroId: string, cardId: string, voted = true) =>
  request(`${ws}/retros/${retroId}/cards/${cardId}/vote`, {
    method: 'PUT',
    actor,
    payload: { voted },
  });

async function retroEvents(workspaceId: string, retroId: string) {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ eventType: auditEvents.eventType })
    .from(auditEvents)
    .where(and(eq(auditEvents.workspaceId, workspaceId), eq(auditEvents.entityId, retroId)));
  return rows.map((row) => row.eventType).sort();
}

describe('starting one', () => {
  test('for a cycle, once: a second is refused, and the board lists it', async () => {
    const { ana, ws, project, cycle, workspace } = await team();
    const retro = await started(ana, ws, project.id, { subjectKind: 'cycle', subjectId: cycle.id });
    expect(retro.retro).toMatchObject({ subjectKind: 'cycle', subjectName: 'Cycle 1', cards: 0 });
    expect(retro.cards).toEqual([]);
    expect(retro.may).toEqual({ write: true, close: true, makeIssue: true, makeDecision: true });

    const again = await start(ana, ws, project.id, { subjectKind: 'cycle', subjectId: cycle.id });
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('retro_exists');

    const listed = await request(`${ws}/projects/${project.id}/retros`, { actor: ana });
    expect(listed.json().retros.map((r: { id: string }) => r.id)).toEqual([retro.retro.id]);
    expect(await retroEvents(workspace.id, retro.retro.id)).toEqual(['retro.started']);
  });

  test('for a milestone; never for one on another board', async () => {
    const { owner, ana, ws, workspace, project, milestone } = await team();
    const retro = await started(ana, ws, project.id, {
      subjectKind: 'milestone',
      subjectId: milestone.id,
    });
    expect(retro.retro.subjectName).toBe('Beta');
    const other = await createProject(owner, workspace.id, 'Other board');
    const elsewhere = await start(ana, ws, other.id, {
      subjectKind: 'milestone',
      subjectId: milestone.id,
    });
    expect(elsewhere.statusCode).toBe(404);
  });
});

describe('cards and +1s', () => {
  test('a card in a column, with its writer; a +1 counts once per person', async () => {
    const { owner, ana, ws, project, cycle } = await team();
    const { retro } = await started(ana, ws, project.id, {
      subjectKind: 'cycle',
      subjectId: cycle.id,
    });
    const added = await addCard(ana, ws, retro.id, 'went_well', 'Shipped the export');
    expect(added.statusCode).toBe(201);
    const card = (added.json() as Detail).cards[0]!;
    expect(card).toMatchObject({ column: 'went_well', body: 'Shipped the export', votes: 0 });
    expect(card.authorName).toBe(ana.name);

    expect((await vote(ana, ws, retro.id, card.id)).statusCode).toBe(200);
    // Twice is still once.
    const twice = (await vote(ana, ws, retro.id, card.id)).json() as Detail;
    expect(twice.cards[0]).toMatchObject({ votes: 1, votedByMe: true });
    const byOwner = (await vote(owner, ws, retro.id, card.id)).json() as Detail;
    expect(byOwner.cards[0]!.votes).toBe(2);
    const back = (await vote(ana, ws, retro.id, card.id, false)).json() as Detail;
    expect(back.cards[0]).toMatchObject({ votes: 1, votedByMe: false });
  });

  test('a blank card, or one in no column, is refused', async () => {
    const { ana, ws, project, cycle } = await team();
    const { retro } = await started(ana, ws, project.id, {
      subjectKind: 'cycle',
      subjectId: cycle.id,
    });
    expect((await addCard(ana, ws, retro.id, 'went_well', '   ')).statusCode).toBe(400);
    expect((await addCard(ana, ws, retro.id, 'sideways', 'Hmm')).statusCode).toBe(400);
    expect((await addCard(ana, ws, retro.id, 'try_next', 'x'.repeat(281))).statusCode).toBe(400);
  });
});

describe('what a card becomes', () => {
  test('an issue on the board, through the issue path, and the card links to it', async () => {
    const { ana, ws, workspace, project, cycle } = await team();
    const { retro } = await started(ana, ws, project.id, {
      subjectKind: 'cycle',
      subjectId: cycle.id,
    });
    const card = (
      (await addCard(ana, ws, retro.id, 'try_next', 'Pair on releases')).json() as Detail
    ).cards[0]!;
    const made = await request(`${ws}/retros/${retro.id}/cards/${card.id}/issue`, {
      method: 'POST',
      actor: ana,
    });
    expect(made.statusCode).toBe(201);
    const linked = (made.json() as Detail).cards[0]!.issue!;
    expect(linked.key).toMatch(/^[A-Z0-9]+-1$/);
    const issue = await request(`${ws}/issues/${linked.id}`, { actor: ana });
    expect(issue.json().issue).toMatchObject({ title: 'Pair on releases', projectId: project.id });
    // Once only.
    const again = await request(`${ws}/retros/${retro.id}/cards/${card.id}/issue`, {
      method: 'POST',
      actor: ana,
    });
    expect(again.statusCode).toBe(409);
    expect(await retroEvents(workspace.id, retro.id)).toEqual([
      'retro.card_to_issue',
      'retro.started',
    ]);
  });

  test('a proposed decision, through the decision path, and the card links to it', async () => {
    const { ana, ws, workspace, project, milestone } = await team();
    const { retro } = await started(ana, ws, project.id, {
      subjectKind: 'milestone',
      subjectId: milestone.id,
    });
    const card = (
      (await addCard(ana, ws, retro.id, 'try_next', 'Freeze on Thursdays')).json() as Detail
    ).cards[0]!;
    const made = await request(`${ws}/retros/${retro.id}/cards/${card.id}/decision`, {
      method: 'POST',
      actor: ana,
    });
    expect(made.statusCode).toBe(201);
    const linked = (made.json() as Detail).cards[0]!.decision!;
    expect(linked.key).toBe('DEC-1');
    const decision = await request(`${ws}/decisions/${linked.id}`, { actor: ana });
    expect(decision.json().decision).toMatchObject({
      title: 'Freeze on Thursdays',
      status: 'proposed',
    });
    expect(await retroEvents(workspace.id, retro.id)).toEqual([
      'retro.card_to_decision',
      'retro.started',
    ]);
  });
});

describe('closing', () => {
  test('makes it read only: no cards, +1s, issues or decisions after', async () => {
    const { ana, owner, ws, workspace, project, cycle } = await team();
    const { retro } = await started(ana, ws, project.id, {
      subjectKind: 'cycle',
      subjectId: cycle.id,
    });
    const card = (
      (await addCard(ana, ws, retro.id, 'went_badly', 'Too many meetings')).json() as Detail
    ).cards[0]!;
    const closed = await request(`${ws}/retros/${retro.id}/close`, {
      method: 'POST',
      actor: owner,
    });
    expect(closed.statusCode).toBe(200);
    expect((closed.json() as Detail).retro.closedAt).not.toBeNull();
    expect((closed.json() as Detail).may).toEqual({
      write: false,
      close: false,
      makeIssue: false,
      makeDecision: false,
    });

    expect((await addCard(ana, ws, retro.id, 'went_well', 'Late')).statusCode).toBe(409);
    expect((await vote(ana, ws, retro.id, card.id)).statusCode).toBe(409);
    for (const what of ['issue', 'decision']) {
      const made = await request(`${ws}/retros/${retro.id}/cards/${card.id}/${what}`, {
        method: 'POST',
        actor: ana,
      });
      expect(made.statusCode).toBe(409);
    }
    const again = await request(`${ws}/retros/${retro.id}/close`, { method: 'POST', actor: ana });
    expect(again.statusCode).toBe(409);
    expect(await retroEvents(workspace.id, retro.id)).toEqual(['retro.closed', 'retro.started']);
  });
});

describe('who sees and writes', () => {
  test('a guest reads it but adds, +1s, starts and closes nothing', async () => {
    const { ana, guest, ws, project, cycle, milestone } = await team();
    const { retro } = await started(ana, ws, project.id, {
      subjectKind: 'cycle',
      subjectId: cycle.id,
    });
    const card = ((await addCard(ana, ws, retro.id, 'went_well', 'Calm week')).json() as Detail)
      .cards[0]!;
    const read = await request(`${ws}/retros/${retro.id}`, { actor: guest });
    expect(read.statusCode).toBe(200);
    expect((read.json() as Detail).may.write).toBe(false);
    expect((await addCard(guest, ws, retro.id, 'went_well', 'Me too')).statusCode).toBe(403);
    expect((await vote(guest, ws, retro.id, card.id)).statusCode).toBe(403);
    const begun = await start(guest, ws, project.id, {
      subjectKind: 'milestone',
      subjectId: milestone.id,
    });
    expect(begun.statusCode).toBe(403);
    const close = await request(`${ws}/retros/${retro.id}/close`, { method: 'POST', actor: guest });
    expect(close.statusCode).toBe(403);
  });

  test('another workspace is told nothing, and cannot reach its cards', async () => {
    const { ana, ws, project, cycle } = await team();
    const { retro } = await started(ana, ws, project.id, {
      subjectKind: 'cycle',
      subjectId: cycle.id,
    });
    const card = ((await addCard(ana, ws, retro.id, 'went_well', 'Ours')).json() as Detail)
      .cards[0]!;
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    const other = `/workspaces/${theirs.id}`;
    expect((await request(`${other}/retros/${retro.id}`, { actor: stranger })).statusCode).toBe(
      404,
    );
    expect((await vote(stranger, other, retro.id, card.id)).statusCode).toBe(404);
    expect((await addCard(stranger, other, retro.id, 'went_well', 'Hi')).statusCode).toBe(404);
    expect((await request(`${ws}/retros/${retro.id}`, { actor: stranger })).statusCode).toBe(404);
  });

  test('a private board’s retrospective is not there for someone off the board', async () => {
    const { owner, ana, ws, project, cycle } = await team();
    const { retro } = await started(owner, ws, project.id, {
      subjectKind: 'cycle',
      subjectId: cycle.id,
    });
    const hidden = await request(`${ws}/projects/${project.id}/privacy`, {
      method: 'PUT',
      actor: owner,
      payload: { private: true, keep: [] },
    });
    expect(hidden.statusCode).toBe(200);
    expect((await request(`${ws}/retros/${retro.id}`, { actor: ana })).statusCode).toBe(404);
  });

  test('a course team’s observer sees no retrospective at all', async () => {
    const { owner, ana, guest, ws, project, cycle } = await team();
    const { retro } = await started(ana, ws, project.id, {
      subjectKind: 'cycle',
      subjectId: cycle.id,
    });
    expect(
      (
        await request(`${ws}/course`, {
          method: 'PUT',
          actor: owner,
          payload: { on: true, timeZone: 'Europe/London' },
        })
      ).statusCode,
    ).toBe(200);
    const made = await request(`${ws}/course/observers/${guest.id}`, {
      method: 'PUT',
      actor: owner,
      payload: { observer: true },
    });
    expect(made.statusCode).toBe(200);
    expect((await request(`${ws}/retros/${retro.id}`, { actor: guest })).statusCode).toBe(403);
    const listed = await request(`${ws}/projects/${project.id}/retros`, { actor: guest });
    expect(listed.statusCode).toBe(403);
  });
});
