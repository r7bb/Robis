import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { BOARD_TEMPLATE_ISSUES_MAX } from '@robis/shared';
import {
  type Actor,
  addMember,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Board templates: a board saved as a starting point (its open issues and
 * whether it uses triage), for new boards to begin from. A snapshot: the
 * board itself is not changed, and a label removed since is left off.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function setUp() {
  const owner = await createActor('Owner');
  const member = await createActor('Member');
  const workspace = await createWorkspace(owner);
  await addMember(owner, workspace.id, member, 'MEMBER');
  const project = await createProject(owner, workspace.id, 'Launch');
  const ws = `/workspaces/${workspace.id}`;
  const file = async (title: string, extra: Record<string, unknown> = {}) =>
    (
      await request(`${ws}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title, ...extra },
      })
    ).json().issue as { id: string; key: string };
  const label = async (name: string) =>
    (
      await request(`${ws}/labels`, {
        method: 'POST',
        actor: owner,
        payload: { name, colour: 'sky' },
      })
    ).json().label as { id: string };
  const save = (actor: Actor, body: Record<string, unknown>, projectId = project.id) =>
    request(`${ws}/projects/${projectId}/board-template`, { method: 'POST', actor, payload: body });
  const newBoard = (actor: Actor, body: Record<string, unknown>) =>
    request(`${ws}/projects`, { method: 'POST', actor, payload: body });
  const titlesOn = async (projectId: string) =>
    (await request(`${ws}/projects/${projectId}/issues`, { actor: owner })).json().issues as {
      id: string;
      title: string;
      status: string;
      priority: string;
      description: string | null;
    }[];
  return { owner, member, workspace, project, ws, file, label, save, newBoard, titlesOn };
}

describe('saving a board', () => {
  test('keeps its open work and triage setting, and leaves the board as it was', async () => {
    const { owner, project, ws, file, label, save } = await setUp();
    const urgent = await label('urgent');
    const venue = await file('Book the venue', { priority: 'HIGH', description: 'Two quotes' });
    await request(`${ws}/issues/${venue.id}/labels`, {
      method: 'PUT',
      actor: owner,
      payload: { labelIds: [urgent.id] },
    });
    await file('Confirm speakers');
    const done = await file('Pick a date');
    await request(`${ws}/issues/${done.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { status: 'DONE' },
    });
    await request(`${ws}/projects/${project.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { triageEnabled: true },
    });

    const saved = await save(owner, { name: 'Conference', description: 'Our usual event' });
    expect(saved.statusCode).toBe(201);
    expect(saved.json().template).toMatchObject({
      name: 'Conference',
      description: 'Our usual event',
      issueCount: 2,
      triageEnabled: true,
    });
    const listed = (await request(`${ws}/board-templates`, { actor: owner })).json();
    expect(listed.templates.map((t: { name: string }) => t.name)).toEqual(['Conference']);
  });

  test('refuses a name already used, and a board with too much open work', async () => {
    const { owner, workspace, ws, file, save } = await setUp();
    await file('One thing');
    expect((await save(owner, { name: 'Sprint' })).statusCode).toBe(201);
    const again = await save(owner, { name: 'sprint' });
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('board_template_name');

    const big = await createProject(owner, workspace.id, 'Big');
    for (let n = 1; n <= BOARD_TEMPLATE_ISSUES_MAX + 1; n++) {
      await request(`${ws}/projects/${big.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title: `Task ${n}` },
      });
    }
    const refused = await save(owner, { name: 'Big one' }, big.id);
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('board_too_big');
    expect(
      (await request(`${ws}/board-templates`, { actor: owner })).json().templates,
    ).toHaveLength(1);
  });
});

describe('a board from a template', () => {
  test('starts with the saved issues in order, to do, with their labels and triage', async () => {
    const { owner, ws, file, label, save, newBoard, titlesOn } = await setUp();
    const urgent = await label('urgent');
    const venue = await file('Book the venue', { priority: 'HIGH', description: 'Two quotes' });
    await request(`${ws}/issues/${venue.id}/labels`, {
      method: 'PUT',
      actor: owner,
      payload: { labelIds: [urgent.id] },
    });
    await file('Confirm speakers', { status: 'IN_PROGRESS' });
    const template = (await save(owner, { name: 'Conference' })).json().template;

    const made = await newBoard(owner, { name: 'Summit 2027', boardTemplateId: template.id });
    expect(made.statusCode).toBe(201);
    const board = made.json().project as { id: string };
    const on = await titlesOn(board.id);
    expect(on.map((i) => i.title).sort()).toEqual(['Book the venue', 'Confirm speakers']);
    expect(on.every((i) => i.status === 'TODO')).toBe(true);
    const copied = on.find((i) => i.title === 'Book the venue')!;
    expect(copied.priority).toBe('HIGH');
    const read = (await request(`${ws}/issues/${copied.id}`, { actor: owner })).json().issue;
    expect(read).toMatchObject({ description: 'Two quotes', labelIds: [urgent.id] });
  });

  test('leaves off a label removed since, and refuses another workspace’s template', async () => {
    const { owner, ws, file, label, save, newBoard, titlesOn } = await setUp();
    const gone = await label('gone');
    const issue = await file('Tidy up');
    await request(`${ws}/issues/${issue.id}/labels`, {
      method: 'PUT',
      actor: owner,
      payload: { labelIds: [gone.id] },
    });
    const template = (await save(owner, { name: 'Tidy' })).json().template;
    await request(`${ws}/labels/${gone.id}`, { method: 'DELETE', actor: owner });

    const board = (await newBoard(owner, { name: 'Again', boardTemplateId: template.id })).json()
      .project as { id: string };
    const [copied] = await titlesOn(board.id);
    const read = await request(`${ws}/issues/${copied!.id}`, { actor: owner });
    expect(read.json().issue.labelIds).toEqual([]);

    const other = await createActor('Other');
    const theirs = await createWorkspace(other);
    const theirProject = await createProject(other, theirs.id, 'Theirs');
    const theirTemplate = (
      await request(`/workspaces/${theirs.id}/projects/${theirProject.id}/board-template`, {
        method: 'POST',
        actor: other,
        payload: { name: 'Theirs' },
      })
    ).json().template;
    const crossed = await newBoard(owner, { name: 'Sneaky', boardTemplateId: theirTemplate.id });
    expect(crossed.statusCode).toBe(400);
    expect(crossed.json().error).toBe('bad_board_template');
    const both = await newBoard(owner, {
      name: 'Both',
      template: 'software',
      boardTemplateId: template.id,
    });
    expect(both.statusCode).toBe(400);
  });
});

describe('who may', () => {
  test('a guest saves none; an agent’s board from a template leaves triage off', async () => {
    const { owner, workspace, project, ws, file, save } = await setUp();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    await file('Something to keep');
    expect((await save(guest, { name: 'Nope' })).statusCode).toBe(403);

    await request(`${ws}/projects/${project.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { triageEnabled: true },
    });
    const template = (await save(owner, { name: 'With triage' })).json().template;
    expect(template.triageEnabled).toBe(true);
    const made = await request(`${ws}/agents`, {
      method: 'POST',
      actor: owner,
      payload: { name: 'Builder', role: 'MEMBER' },
    });
    const bot = { authorization: `Bearer ${made.json().token.secret}` };
    const byBot = await request(`${ws}/projects`, {
      method: 'POST',
      headers: bot,
      payload: { name: 'Bot board', boardTemplateId: template.id },
    });
    expect(byBot.statusCode).toBe(201);
    // Only a person sets up triage; the issues still come.
    expect(byBot.json().project.triageEnabled).toBe(false);
  });
});

describe('removing one', () => {
  test('by whoever saved it or an admin; boards made from it stay', async () => {
    const { owner, member, ws, file, save, newBoard, titlesOn } = await setUp();
    await file('Keep me');
    const template = (await save(owner, { name: 'Mine' })).json().template;
    const board = (await newBoard(owner, { name: 'Made', boardTemplateId: template.id })).json()
      .project as { id: string };

    const byMember = await request(`${ws}/board-templates/${template.id}`, {
      method: 'DELETE',
      actor: member,
    });
    expect(byMember.statusCode).toBe(403);
    const byOwner = await request(`${ws}/board-templates/${template.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(byOwner.statusCode).toBe(204);
    expect((await request(`${ws}/board-templates`, { actor: owner })).json().templates).toEqual([]);
    expect((await titlesOn(board.id)).map((i) => i.title)).toEqual(['Keep me']);
    const missing = await request(`${ws}/board-templates/not-an-id`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(missing.statusCode).toBe(404);
  });
});

describe('making boards', () => {
  test('is limited per minute, like the other writes that bring many rows', async () => {
    const me = await createActor('Maker');
    const workspace = await createWorkspace(me);
    const make = (n: number) =>
      request(`/workspaces/${workspace.id}/projects`, {
        method: 'POST',
        actor: me,
        payload: { name: `Board ${n}` },
      });
    for (let n = 0; n < 20; n++) expect((await make(n)).statusCode).toBe(201);
    expect((await make(20)).statusCode).toBe(429);
  });
});
