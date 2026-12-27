import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, projectMembers } from '@robis/database';
import { and, eq } from 'drizzle-orm';
import { closeHarness, getHarness, request, resetDatabase } from './harness.ts';
import {
  bearer,
  expectNothingOf,
  insiderCallers,
  outsiderCallers,
  privateBoardWorld,
  SECRET_BOARD,
  SECRET_TITLE,
} from './private-board-fixture.ts';

/**
 * Private boards, the board itself: who may read it, who sees it listed,
 * the admins' list by name, joining it in the open, and making a board
 * private or public again.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

describe('a private board', () => {
  test('is listed and read by its people only, an admin and an agent included', async () => {
    const world = await privateBoardWorld();
    const { workspace, board, issue } = world;
    for (const caller of outsiderCallers(world)) {
      const listed = await request(`/workspaces/${workspace.id}/projects`, caller.options);
      expect(listed.statusCode).toBe(200);
      expectNothingOf(world, listed.body, `${caller.label} list`);
      expect(listed.body).toContain('Open Board');
      for (const path of [
        `/projects/${board.id}`,
        `/projects/${board.id}/issues`,
        `/issues/${issue.id}`,
        `/projects/${board.id}/people`,
      ]) {
        const response = await request(`/workspaces/${workspace.id}${path}`, caller.options);
        expect([caller.label, path, response.statusCode]).toEqual([caller.label, path, 404]);
        expectNothingOf(world, response.body, `${caller.label} ${path}`);
      }
    }
    for (const caller of insiderCallers(world)) {
      const listed = await request(`/workspaces/${workspace.id}/projects`, caller.options);
      expect(listed.body).toContain(SECRET_BOARD);
      const read = await request(`/workspaces/${workspace.id}/issues/${issue.id}`, caller.options);
      expect([caller.label, read.statusCode]).toEqual([caller.label, 200]);
      expect(read.body).toContain(SECRET_TITLE);
    }
  });

  test('an outsider cannot file onto it, change it or delete it', async () => {
    const world = await privateBoardWorld();
    const { workspace, board, issue } = world;
    const { admin, member } = world.outsiders;
    const filed = await request(`/workspaces/${workspace.id}/projects/${board.id}/issues`, {
      method: 'POST',
      actor: member,
      payload: { title: 'Sneaking in' },
    });
    expect(filed.statusCode).toBe(404);
    const changed = await request(`/workspaces/${workspace.id}/issues/${issue.id}`, {
      method: 'PATCH',
      actor: member,
      payload: { title: 'Renamed' },
    });
    expect(changed.statusCode).toBe(404);
    const deleted = await request(`/workspaces/${workspace.id}/projects/${board.id}`, {
      method: 'DELETE',
      actor: admin,
    });
    expect(deleted.statusCode).toBe(404);
    const agentFiled = await request(`/workspaces/${workspace.id}/projects/${board.id}/issues`, {
      method: 'POST',
      headers: bearer(world.agent),
      payload: { title: 'Bot sneaking in' },
    });
    expect(agentFiled.statusCode).toBe(404);
  });

  test('admins see it by name only, and joining is in the open', async () => {
    const world = await privateBoardWorld();
    const { workspace, board } = world;
    const { admin, member } = world.outsiders;

    const refused = await request(`/workspaces/${workspace.id}/private-boards`, { actor: member });
    expect(refused.statusCode).toBe(403);
    const agentRefused = await request(`/workspaces/${workspace.id}/private-boards`, {
      headers: bearer(world.agent),
    });
    expect(agentRefused.statusCode).toBe(403);

    const listed = await request(`/workspaces/${workspace.id}/private-boards`, { actor: admin });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().boards).toEqual([
      { id: board.id, name: SECRET_BOARD, people: 4, joined: false },
    ]);
    // Names only: never a title.
    expect(listed.body).not.toContain(SECRET_TITLE);

    const joined = await request(`/workspaces/${workspace.id}/private-boards/${board.id}/join`, {
      method: 'POST',
      actor: admin,
    });
    expect(joined.statusCode).toBe(200);
    const read = await request(`/workspaces/${workspace.id}/projects/${board.id}/issues`, {
      actor: admin,
    });
    expect(read.statusCode).toBe(200);
    expect(read.body).toContain(SECRET_TITLE);

    // The board's people see that an admin joined.
    const people = await request(`/workspaces/${workspace.id}/projects/${board.id}/people`, {
      actor: world.insiders.insider,
    });
    const events = people.json().events as { kind: string; actorName: string | null }[];
    expect(events[0]).toMatchObject({ kind: 'admin_joined', actorName: 'Admin Outside' });

    const { db } = await getHarness();
    const [entry] = await db
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.eventType, 'project.admin_joined'),
        ),
      );
    expect(JSON.parse(entry!.payload)).toMatchObject({ userId: admin.id });
  });

  test('a member who leaves the workspace comes off it', async () => {
    const world = await privateBoardWorld();
    const { workspace, board } = world;
    const left = await request(`/workspaces/${workspace.id}/members/me`, {
      method: 'DELETE',
      actor: world.insiders.insider,
    });
    expect([200, 204]).toContain(left.statusCode);
    const { db } = await getHarness();
    const seats = await db
      .select()
      .from(projectMembers)
      .where(
        and(
          eq(projectMembers.projectId, board.id),
          eq(projectMembers.userId, world.insiders.insider.id),
        ),
      );
    expect(seats).toEqual([]);
  });

  test('the last person on a private board stays on it', async () => {
    const world = await privateBoardWorld();
    const { workspace, board, owner } = world;
    const path = `/workspaces/${workspace.id}/projects/${board.id}/people`;
    for (const id of [
      world.insiders.insider.id,
      world.insiders.insideGuest.id,
      world.insideAgent.id,
    ]) {
      const off = await request(`${path}/${id}`, { method: 'DELETE', actor: owner });
      expect(off.statusCode).toBe(200);
    }
    const last = await request(`${path}/${owner.id}`, { method: 'DELETE', actor: owner });
    expect(last.statusCode).toBe(409);
  });

  test('a guest on it may leave it, not take others off', async () => {
    const world = await privateBoardWorld();
    const { workspace, board } = world;
    const path = `/workspaces/${workspace.id}/projects/${board.id}/people`;
    const others = await request(`${path}/${world.insiders.insider.id}`, {
      method: 'DELETE',
      actor: world.insiders.insideGuest,
    });
    expect(others.statusCode).toBe(403);
    const added = await request(path, {
      method: 'POST',
      actor: world.insiders.insideGuest,
      payload: { userId: world.outsiders.member.id },
    });
    expect(added.statusCode).toBe(403);
    const leaves = await request(`${path}/${world.insiders.insideGuest.id}`, {
      method: 'DELETE',
      actor: world.insiders.insideGuest,
    });
    expect(leaves.statusCode).toBe(200);
    const gone = await request(`/workspaces/${workspace.id}/projects/${board.id}`, {
      actor: world.insiders.insideGuest,
    });
    expect(gone.statusCode).toBe(404);
  });
});

describe('making a board private or public', () => {
  test('only an admin, who stays on it with whoever they keep; the rest lose it', async () => {
    const world = await privateBoardWorld();
    const { workspace, open, owner } = world;
    const { admin, member, guest } = world.outsiders;
    const path = `/workspaces/${workspace.id}/projects/${open.id}`;

    // The guest touches the board: they are among those who would lose it.
    const issues = await request(`${path}/issues`, { actor: owner });
    const issueId = issues.json().issues[0].id as string;
    await request(`/workspaces/${workspace.id}/issues/${issueId}/comments`, {
      method: 'POST',
      actor: guest,
      payload: { body: 'A guest was here' },
    });

    const byMember = await request(`${path}/privacy`, {
      method: 'PUT',
      actor: member,
      payload: { private: true, keep: [] },
    });
    expect(byMember.statusCode).toBe(403);
    const byAgent = await request(`${path}/privacy`, {
      method: 'PUT',
      headers: bearer(world.agent),
      payload: { private: true, keep: [] },
    });
    expect(byAgent.statusCode).toBe(403);

    const losing = await request(`${path}/privacy/would-lose`, { actor: admin });
    expect(losing.statusCode).toBe(200);
    const names = (losing.json().people as { name: string }[]).map((p) => p.name);
    expect(names).toContain('Guest Outside');
    expect(names).toContain('Board Maker');

    const made = await request(`${path}/privacy`, {
      method: 'PUT',
      actor: admin,
      payload: { private: true, keep: [member.id] },
    });
    expect(made.statusCode).toBe(200);
    expect(made.json().private).toBe(true);
    const on = (made.json().people as { userId: string }[]).map((p) => p.userId).sort();
    expect(on).toEqual([admin.id, member.id].sort());

    expect((await request(path, { actor: guest })).statusCode).toBe(404);
    expect((await request(path, { actor: owner })).statusCode).toBe(404);
    expect((await request(path, { actor: member })).statusCode).toBe(200);

    const back = await request(`${path}/privacy`, {
      method: 'PUT',
      actor: admin,
      payload: { private: false },
    });
    expect(back.statusCode).toBe(200);
    expect((await request(path, { actor: guest })).statusCode).toBe(200);
    const kinds = (back.json().events as { kind: string }[]).map((e) => e.kind);
    expect(kinds.slice(0, 2)).toEqual(['made_public', 'made_private']);
  });

  test('a board is public unless made private', async () => {
    const world = await privateBoardWorld();
    const listed = await request(`/workspaces/${world.workspace.id}/projects`, {
      actor: world.outsiders.guest,
    });
    const open = (listed.json().projects as { name: string; private: boolean }[]).find(
      (p) => p.name === 'Open Board',
    );
    expect(open?.private).toBe(false);
  });
});
