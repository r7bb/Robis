import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  auditEvents,
  initiativeProjects,
  initiatives,
  issues,
  projects,
  projectUpdates,
} from '@robis/database';
import { INITIATIVE_PROJECTS_MAX, INITIATIVES_MAX } from '@robis/shared';
import { eq } from 'drizzle-orm';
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
 * Initiatives: a goal over several boards. Started, changed and deleted by
 * members, read by guests; a board from another workspace is refused; the
 * numbers add up closed and total issues across its boards and count each
 * board's latest health; and there are limits per workspace and per
 * initiative.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

type Health = { on_track: number; at_risk: number; off_track: number; none: number };
type Initiative = {
  id: string;
  name: string;
  description: string | null;
  ownerId: string | null;
  ownerName: string | null;
  targetOn: string | null;
  status: string;
  projectCount: number;
  issuesTotal: number;
  issuesClosed: number;
  health: Health;
};
type Detail = {
  initiative: Initiative;
  projects: {
    id: string;
    name: string;
    issuesTotal: number;
    issuesClosed: number;
    health: string | null;
  }[];
};

async function workspace() {
  const owner = await createActor('Owner');
  const made = await createWorkspace(owner);
  const ws = `/workspaces/${made.id}`;
  return { owner, workspace: made, ws };
}

const start = (actor: Actor, ws: string, payload: object) =>
  request(`${ws}/initiatives`, { method: 'POST', actor, payload });

const listOf = async (actor: Actor, ws: string) =>
  (await request(`${ws}/initiatives`, { actor })).json<{ initiatives: Initiative[] }>().initiatives;

const addBoard = (actor: Actor, ws: string, initiativeId: string, projectId: string) =>
  request(`${ws}/initiatives/${initiativeId}/projects`, {
    method: 'POST',
    actor,
    payload: { projectId },
  });

async function file(actor: Actor, ws: string, projectId: string, title: string) {
  const made = await request(`${ws}/projects/${projectId}/issues`, {
    method: 'POST',
    actor,
    payload: { title },
  });
  return made.json().issue as { id: string };
}

const close = (actor: Actor, ws: string, issueId: string, status = 'DONE') =>
  request(`${ws}/issues/${issueId}`, { method: 'PATCH', actor, payload: { status } });

describe('initiatives', () => {
  test('start one, change each part of it, and delete it', async () => {
    const { owner, workspace: made, ws } = await workspace();
    const started = await start(owner, ws, { name: '  Launch in Spain ' });
    expect(started.statusCode).toBe(201);
    const initiative = started.json<{ initiative: Initiative }>().initiative;
    expect(initiative).toMatchObject({
      name: 'Launch in Spain',
      description: null,
      ownerId: null,
      targetOn: null,
      status: 'active',
      projectCount: 0,
      issuesTotal: 0,
      issuesClosed: 0,
      health: { on_track: 0, at_risk: 0, off_track: 0, none: 0 },
    });

    const path = `${ws}/initiatives/${initiative.id}`;
    const changed = await request(path, {
      method: 'PATCH',
      actor: owner,
      payload: {
        name: 'Launch in Spain and Portugal',
        description: 'Both markets by spring.\nPrivate detail',
        ownerId: owner.id,
        targetOn: '2027-03-31',
        status: 'planned',
      },
    });
    expect(changed.statusCode).toBe(200);
    expect(changed.json<{ initiative: Initiative }>().initiative).toMatchObject({
      name: 'Launch in Spain and Portugal',
      description: 'Both markets by spring.\nPrivate detail',
      ownerId: owner.id,
      ownerName: 'Owner',
      targetOn: '2027-03-31',
      status: 'planned',
    });

    // A blank description is none; an empty change is refused.
    const blank = await request(path, {
      method: 'PATCH',
      actor: owner,
      payload: { description: '   ' },
    });
    expect(blank.json<{ initiative: Initiative }>().initiative.description).toBeNull();
    expect((await request(path, { method: 'PATCH', actor: owner, payload: {} })).statusCode).toBe(
      400,
    );

    expect((await request(path, { method: 'DELETE', actor: owner })).statusCode).toBe(204);
    expect(await listOf(owner, ws)).toEqual([]);
    expect((await request(path, { actor: owner })).statusCode).toBe(404);

    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ type: auditEvents.eventType, payload: auditEvents.payload })
      .from(auditEvents)
      .where(eq(auditEvents.workspaceId, made.id));
    const types = trail.map((row) => row.type);
    expect(types).toContain('initiative.created');
    expect(types).toContain('initiative.updated');
    expect(types).toContain('initiative.deleted');
    // The description never goes into the trail.
    expect(JSON.stringify(trail)).not.toContain('Private detail');
  });

  test('an owner must be a person in the workspace', async () => {
    const { owner, ws } = await workspace();
    const stranger = await createActor('Stranger');
    const refused = await start(owner, ws, { name: 'Goal', ownerId: stranger.id });
    expect(refused.statusCode).toBe(400);
    expect(refused.json<{ error: string }>().error).toBe('bad_owner');
  });

  test('add and remove boards; adding one again changes nothing', async () => {
    const { owner, workspace: made, ws } = await workspace();
    const web = await createProject(owner, made.id, 'Web');
    const app = await createProject(owner, made.id, 'App');
    const { initiative } = (await start(owner, ws, { name: 'Launch' })).json<{
      initiative: Initiative;
    }>();

    const added = await addBoard(owner, ws, initiative.id, web.id);
    expect(added.statusCode).toBe(201);
    expect(added.json<Detail>().projects.map((p) => p.name)).toEqual(['Web']);
    await addBoard(owner, ws, initiative.id, app.id);
    const again = await addBoard(owner, ws, initiative.id, web.id);
    expect(again.statusCode).toBe(201);
    expect(again.json<Detail>().projects.map((p) => p.name)).toEqual(['App', 'Web']);
    expect(again.json<Detail>().initiative.projectCount).toBe(2);

    const removed = await request(`${ws}/initiatives/${initiative.id}/projects/${web.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(removed.statusCode).toBe(200);
    expect(removed.json<Detail>().projects.map((p) => p.name)).toEqual(['App']);

    // The board itself stays.
    const boards = (await request(`${ws}/projects`, { actor: owner })).json<{
      projects: { id: string }[];
    }>().projects;
    expect(boards.map((b) => b.id)).toContain(web.id);

    // A deleted board leaves the initiative with it.
    await request(`${ws}/projects/${app.id}`, { method: 'DELETE', actor: owner });
    const detail = (
      await request(`${ws}/initiatives/${initiative.id}`, { actor: owner })
    ).json<Detail>();
    expect(detail.projects).toEqual([]);
  });

  test('a board or initiative from another workspace is not found', async () => {
    const { owner, workspace: made, ws } = await workspace();
    const { initiative } = (await start(owner, ws, { name: 'Ours' })).json<{
      initiative: Initiative;
    }>();
    const stranger = await createActor('Stranger');
    const theirs = await createWorkspace(stranger, 'Theirs');
    const theirBoard = await createProject(stranger, theirs.id, 'Their board');

    const refused = await addBoard(owner, ws, initiative.id, theirBoard.id);
    expect(refused.statusCode).toBe(404);
    const { ownerDb } = await getHarness();
    expect(
      await ownerDb
        .select()
        .from(initiativeProjects)
        .where(eq(initiativeProjects.workspaceId, made.id)),
    ).toEqual([]);

    const theirWs = `/workspaces/${theirs.id}`;
    expect(
      (await request(`${theirWs}/initiatives/${initiative.id}`, { actor: stranger })).statusCode,
    ).toBe(404);
    expect(
      (
        await request(`${theirWs}/initiatives/${initiative.id}`, {
          method: 'DELETE',
          actor: stranger,
        })
      ).statusCode,
    ).toBe(404);
    expect(await listOf(stranger, theirWs)).toEqual([]);
  });

  test('the numbers add up closed and total issues across two boards, with each board’s health', async () => {
    const { owner, workspace: made, ws } = await workspace();
    const web = await createProject(owner, made.id, 'Web');
    const app = await createProject(owner, made.id, 'App');
    const elsewhere = await createProject(owner, made.id, 'Elsewhere');

    const webIssues = [
      await file(owner, ws, web.id, 'One'),
      await file(owner, ws, web.id, 'Two'),
      await file(owner, ws, web.id, 'Three'),
    ];
    const appIssues = [
      await file(owner, ws, app.id, 'Four'),
      await file(owner, ws, app.id, 'Five'),
    ];
    await file(owner, ws, elsewhere.id, 'Not counted');
    await close(owner, ws, webIssues[0]!.id);
    await close(owner, ws, webIssues[1]!.id, 'CANCELED');
    await close(owner, ws, appIssues[0]!.id);

    await request(`${ws}/projects/${web.id}/updates`, {
      method: 'POST',
      actor: owner,
      payload: { health: 'at_risk', body: 'Slipping' },
    });
    await request(`${ws}/projects/${web.id}/updates`, {
      method: 'POST',
      actor: owner,
      payload: { health: 'on_track', body: 'Back on course' },
    });

    // Waiting in triage is not yet on the board, and an update past thirty
    // days says nothing about how a board is going now.
    const { ownerDb } = await getHarness();
    await ownerDb.insert(issues).values({
      workspaceId: made.id,
      projectId: web.id,
      number: 900,
      title: 'Still in triage',
      position: 'z900',
      triageEnteredAt: new Date(),
      createdBy: owner.id,
    });
    await ownerDb.insert(projectUpdates).values({
      workspaceId: made.id,
      projectId: app.id,
      authorId: owner.id,
      health: 'off_track',
      body: 'Long ago',
      createdAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000),
    });

    const { initiative } = (await start(owner, ws, { name: 'Launch' })).json<{
      initiative: Initiative;
    }>();
    await addBoard(owner, ws, initiative.id, web.id);
    await addBoard(owner, ws, initiative.id, app.id);

    const [listed] = await listOf(owner, ws);
    expect(listed).toMatchObject({
      projectCount: 2,
      issuesTotal: 5,
      issuesClosed: 3,
      health: { on_track: 1, at_risk: 0, off_track: 0, none: 1 },
    });

    const detail = (
      await request(`${ws}/initiatives/${initiative.id}`, { actor: owner })
    ).json<Detail>();
    expect(detail.initiative).toMatchObject({ issuesTotal: 5, issuesClosed: 3 });
    expect(detail.projects).toEqual([
      expect.objectContaining({ name: 'App', issuesTotal: 2, issuesClosed: 1, health: null }),
      expect.objectContaining({
        name: 'Web',
        issuesTotal: 3,
        issuesClosed: 2,
        health: 'on_track',
      }),
    ]);
  });

  test('a guest may look but not change anything', async () => {
    const { owner, workspace: made, ws } = await workspace();
    const web = await createProject(owner, made.id, 'Web');
    const { initiative } = (await start(owner, ws, { name: 'Launch' })).json<{
      initiative: Initiative;
    }>();
    const guest = await createActor('Guest');
    await addMember(owner, made.id, guest, 'GUEST');
    const path = `${ws}/initiatives/${initiative.id}`;

    expect((await request(`${ws}/initiatives`, { actor: guest })).statusCode).toBe(200);
    expect((await request(path, { actor: guest })).statusCode).toBe(200);
    expect((await start(guest, ws, { name: 'Mine' })).statusCode).toBe(403);
    expect(
      (await request(path, { method: 'PATCH', actor: guest, payload: { name: 'Renamed' } }))
        .statusCode,
    ).toBe(403);
    expect((await addBoard(guest, ws, initiative.id, web.id)).statusCode).toBe(403);
    expect(
      (await request(`${path}/projects/${web.id}`, { method: 'DELETE', actor: guest })).statusCode,
    ).toBe(403);
    expect((await request(path, { method: 'DELETE', actor: guest })).statusCode).toBe(403);

    // A member may.
    const member = await createActor('Member');
    await addMember(owner, made.id, member, 'MEMBER');
    expect((await addBoard(member, ws, initiative.id, web.id)).statusCode).toBe(201);
    expect(
      (await request(path, { method: 'PATCH', actor: member, payload: { ownerId: member.id } }))
        .statusCode,
    ).toBe(200);
  });

  test('at most the limit per workspace and boards per initiative', async () => {
    const { owner, workspace: made, ws } = await workspace();
    const { ownerDb } = await getHarness();
    await ownerDb.insert(initiatives).values(
      Array.from({ length: INITIATIVES_MAX }, (_, n) => ({
        workspaceId: made.id,
        name: `Goal ${n}`,
      })),
    );
    const full = await start(owner, ws, { name: 'One too many' });
    expect(full.statusCode).toBe(409);
    expect(full.json<{ error: string }>().error).toBe('too_many');

    const [first] = await ownerDb
      .select({ id: initiatives.id })
      .from(initiatives)
      .where(eq(initiatives.workspaceId, made.id))
      .limit(1);
    const boards = await ownerDb
      .insert(projects)
      .values(
        Array.from({ length: INITIATIVE_PROJECTS_MAX }, (_, n) => ({
          workspaceId: made.id,
          key: `B${n}`,
          name: `Board ${n}`,
          createdBy: owner.id,
        })),
      )
      .returning({ id: projects.id });
    await ownerDb.insert(initiativeProjects).values(
      boards.map((board) => ({
        initiativeId: first!.id,
        projectId: board.id,
        workspaceId: made.id,
      })),
    );
    const extra = await createProject(owner, made.id, 'Extra');
    const refused = await addBoard(owner, ws, first!.id, extra.id);
    expect(refused.statusCode).toBe(409);
    expect(refused.json<{ error: string }>().error).toBe('too_many');
    // One already there can still be added again.
    expect((await addBoard(owner, ws, first!.id, boards[0]!.id)).statusCode).toBe(201);
  });
});
