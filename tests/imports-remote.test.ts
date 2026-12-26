import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import {
  auditEvents,
  boardStates,
  comments,
  issueBlocks,
  issueImports,
  issueRelations,
  issues,
  projects,
} from '@robis/database';
import { and, asc, eq } from 'drizzle-orm';
import {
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
 * Importing straight from Linear and Jira, with each tracker answered by
 * hand (no network): issues land with their statuses, priorities, labels,
 * comments, due days, points, parents and links; an assignee only when a
 * member of this workspace has that address; running it again adds
 * nothing; and the key is used and never kept.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const realFetch = globalThis.fetch;
let asked: { url: string; init?: RequestInit }[] = [];
afterEach(() => {
  globalThis.fetch = realFetch;
  asked = [];
});

/** Answer requests to `host` with `answer`; anything else goes to the real fetch. */
function fake(host: string, answer: (url: string, body: unknown) => unknown, status = 200) {
  spyOn(globalThis, 'fetch').mockImplementation((async (input: string, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith(host)) return realFetch(input, init);
    asked.push({ url, init });
    if (status !== 200) return new Response('{}', { status });
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    return Response.json(answer(url, body));
  }) as typeof fetch);
}

const LINEAR = 'https://api.linear.app/graphql';

function linearIssue(id: string, title: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    identifier: `ENG-${id}`,
    title,
    description: null,
    priority: 0,
    estimate: null,
    dueDate: null,
    createdAt: `2026-01-0${id}T00:00:00Z`,
    state: { name: 'Todo', type: 'unstarted' },
    assignee: null,
    parent: null,
    labels: { nodes: [] },
    comments: { nodes: [] },
    relations: { nodes: [] },
    ...extra,
  };
}

/** Linear with one team holding these issues, in two pages. */
function fakeLinear(teamIssues: unknown[]) {
  fake(LINEAR, (_url, body) => {
    const { query, variables } = body as { query: string; variables: { after?: string | null } };
    if (query.includes('teams(')) {
      return {
        data: {
          teams: {
            nodes: [{ id: 'team-1', name: 'Web', key: 'ENG', issueCount: teamIssues.length }],
          },
        },
      };
    }
    const first = !variables.after;
    const half = Math.ceil(teamIssues.length / 2);
    return {
      data: {
        team: {
          issues: {
            pageInfo: { hasNextPage: first, endCursor: first ? 'c1' : null },
            nodes: first ? teamIssues.slice(0, half) : teamIssues.slice(half),
          },
        },
      },
    };
  });
}

async function boardOf(workspaceId: string, projectId: string) {
  const { db } = await getHarness();
  return db
    .select()
    .from(issues)
    .where(and(eq(issues.workspaceId, workspaceId), eq(issues.projectId, projectId)))
    .orderBy(asc(issues.number));
}

async function setup() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  return { owner, workspace, project };
}

const linearPath = (workspaceId: string, projectId: string) =>
  `/workspaces/${workspaceId}/projects/${projectId}/import/linear`;

describe('from Linear', () => {
  test('lists the teams with their counts, the key sent as it is', async () => {
    fakeLinear([linearIssue('1', 'One')]);
    const { owner, workspace, project } = await setup();
    const teams = await request(`${linearPath(workspace.id, project.id)}/teams`, {
      method: 'POST',
      actor: owner,
      payload: { apiKey: 'lin_api_secret' },
    });
    expect(teams.statusCode).toBe(200);
    expect(teams.json() as unknown).toEqual({
      teams: [{ id: 'team-1', name: 'Web', key: 'ENG', issues: 1 }],
    });
    expect(new Headers(asked[0]!.init?.headers).get('authorization')).toBe('lin_api_secret');
  });

  test('imports issues with everything they carry, assignees only from members; once', async () => {
    const { owner, workspace, project } = await setup();
    const member = await createActor('Ana');
    await addMember(owner, workspace.id, member, 'MEMBER');
    // Someone with an account elsewhere, not in this workspace: never assigned, never invited.
    const outsider = await createActor('Outsider');
    const { db } = await getHarness();
    await db
      .update(projects)
      .set({ estimateScale: 'points' })
      .where(and(eq(projects.id, project.id), eq(projects.workspaceId, workspace.id)));
    await db.insert(boardStates).values({
      workspaceId: workspace.id,
      projectId: project.id,
      category: 'IN_PROGRESS',
      name: 'In Review',
      colour: 'sky',
      position: 0,
    });
    fakeLinear([
      linearIssue('1', 'Parent work', {
        priority: 1,
        assignee: { email: member.email.toUpperCase() },
        relations: { nodes: [{ type: 'blocks', relatedIssue: { id: '2' } }] },
      }),
      linearIssue('2', 'Child work', {
        state: { name: 'In Review', type: 'started' },
        priority: 3,
        estimate: 4,
        dueDate: '2026-04-10',
        parent: { id: '1' },
        assignee: { email: outsider.email },
        labels: { nodes: [{ name: 'bug' }] },
        comments: {
          nodes: [
            { body: 'Seen on Safari', createdAt: '2026-01-03T08:00:00Z', user: { name: 'Bo' } },
          ],
        },
      }),
      linearIssue('3', 'Finished', {
        state: { name: 'Shipped', type: 'completed' },
        assignee: { email: 'nobody@example.com' },
        relations: {
          nodes: [
            { type: 'related', relatedIssue: { id: '1' } },
            { type: 'blocks', relatedIssue: { id: 'gone' } },
          ],
        },
      }),
    ]);
    const path = linearPath(workspace.id, project.id);
    const payload = { apiKey: 'lin_api_secret', teamId: 'team-1' };
    const first = await request(path, { method: 'POST', actor: owner, payload });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({
      found: 3,
      created: 3,
      skipped: 0,
      labelsCreated: 1,
      comments: 1,
      linked: 3,
      peopleNotMatched: 2,
    });

    const board = await boardOf(workspace.id, project.id);
    const byTitle = new Map(board.map((issue) => [issue.title, issue]));
    const parent = byTitle.get('Parent work')!;
    const child = byTitle.get('Child work')!;
    const finished = byTitle.get('Finished')!;
    expect(parent).toMatchObject({ status: 'TODO', priority: 'URGENT', assigneeId: member.id });
    expect(child).toMatchObject({
      status: 'IN_PROGRESS',
      priority: 'MEDIUM',
      assigneeId: null,
      dueOn: '2026-04-10',
      estimatePoints: 5,
      parentId: parent.id,
    });
    expect(child.stateId).not.toBeNull();
    // A status the board lacks is not made: it stays in its category's own.
    expect(finished).toMatchObject({ status: 'DONE', stateId: null, assigneeId: null });

    const thread = await db
      .select({ body: comments.body, authorId: comments.authorId })
      .from(comments)
      .where(and(eq(comments.issueId, child.id), eq(comments.workspaceId, workspace.id)));
    expect(thread).toEqual([
      { body: 'Originally by Bo on 2026-01-03\n\nSeen on Safari', authorId: owner.id },
    ]);
    const blocks = await db
      .select()
      .from(issueBlocks)
      .where(eq(issueBlocks.workspaceId, workspace.id));
    expect(blocks.map((b) => [b.blockerId, b.blockedId])).toEqual([[parent.id, child.id]]);
    const related = await db
      .select()
      .from(issueRelations)
      .where(eq(issueRelations.workspaceId, workspace.id));
    expect(related).toHaveLength(1);

    // The trail says what came, never the key.
    const trail = await db
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.eventType, 'issues.imported'),
        ),
      );
    expect(trail).toHaveLength(1);
    expect(JSON.parse(trail[0]!.payload)).toMatchObject({
      source: 'linear',
      created: 3,
      linked: 3,
    });
    expect(trail[0]!.payload).not.toContain('lin_api_secret');

    const again = await request(path, { method: 'POST', actor: owner, payload });
    expect(again.json()).toMatchObject({ created: 0, skipped: 3, linked: 0, comments: 0 });
    expect(await boardOf(workspace.id, project.id)).toHaveLength(3);
  });

  test('an interrupted import picks up where it stopped, linking what came before', async () => {
    const { owner, workspace, project } = await setup();
    const path = linearPath(workspace.id, project.id);
    const payload = { apiKey: 'k', teamId: 'team-1' };
    // The first run brings only the parent: the rest of the team failed to arrive.
    fakeLinear([linearIssue('1', 'Parent work')]);
    expect((await request(path, { method: 'POST', actor: owner, payload })).json()).toMatchObject({
      created: 1,
    });
    globalThis.fetch = realFetch;
    fakeLinear([
      linearIssue('1', 'Parent work'),
      linearIssue('2', 'Child work', { parent: { id: '1' } }),
    ]);
    expect((await request(path, { method: 'POST', actor: owner, payload })).json()).toMatchObject({
      created: 1,
      skipped: 1,
      linked: 1,
    });
    const board = await boardOf(workspace.id, project.id);
    const parent = board.find((issue) => issue.title === 'Parent work')!;
    expect(board.find((issue) => issue.title === 'Child work')!.parentId).toBe(parent.id);
  });

  test('a refused key is said plainly; a guest cannot import', async () => {
    fake(LINEAR, () => ({}), 401);
    const { owner, workspace, project } = await setup();
    const path = linearPath(workspace.id, project.id);
    const refused = await request(path, {
      method: 'POST',
      actor: owner,
      payload: { apiKey: 'lin_api_secret', teamId: 'team-1' },
    });
    expect(refused.statusCode).toBe(400);
    expect(refused.json().error).toBe('linear_refused');
    expect(refused.body).not.toContain('lin_api_secret');
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    const asGuest = await request(path, {
      method: 'POST',
      actor: guest,
      payload: { apiKey: 'k', teamId: 'team-1' },
    });
    expect(asGuest.statusCode).toBe(403);
  });
});

describe('between workspaces', () => {
  test('an import lands only in its own board; the same issues elsewhere are their own', async () => {
    const { owner, workspace, project } = await setup();
    const other = await createActor('Other');
    const theirs = await createWorkspace(other, 'Theirs');
    const theirProject = await createProject(other, theirs.id);
    fakeLinear([linearIssue('1', 'Shared idea', { assignee: { email: other.email } })]);
    const payload = { apiKey: 'k', teamId: 'team-1' };

    // Someone not in the workspace cannot import into its board, nor learn of it.
    const intruding = await request(linearPath(workspace.id, project.id), {
      method: 'POST',
      actor: other,
      payload,
    });
    expect([403, 404]).toContain(intruding.statusCode);
    // A board of another workspace, named under one's own, is not found.
    const crossed = await request(linearPath(theirs.id, project.id), {
      method: 'POST',
      actor: other,
      payload,
    });
    expect(crossed.statusCode).toBe(404);

    const mine = await request(linearPath(workspace.id, project.id), {
      method: 'POST',
      actor: owner,
      payload,
    });
    expect(mine.json()).toMatchObject({ created: 1, peopleNotMatched: 1 });
    const there = await request(linearPath(theirs.id, theirProject.id), {
      method: 'POST',
      actor: other,
      payload,
    });
    expect(there.json()).toMatchObject({ created: 1, skipped: 0, peopleNotMatched: 0 });

    const [ours] = await boardOf(workspace.id, project.id);
    const [their] = await boardOf(theirs.id, theirProject.id);
    // Their member is not ours: assigned there, not here.
    expect(ours!.assigneeId).toBeNull();
    expect(their!.assigneeId).toBe(other.id);
    const { db } = await getHarness();
    const marks = await db
      .select()
      .from(issueImports)
      .where(eq(issueImports.workspaceId, workspace.id));
    expect(marks.map((m) => m.issueId)).toEqual([ours!.id]);
  });
});

const SITE = 'https://acme.atlassian.net';

function jiraIssue(id: string, summary: string, fields: Record<string, unknown> = {}) {
  return {
    id,
    key: `ABC-${id}`,
    fields: {
      summary,
      status: { name: 'To Do', statusCategory: { key: 'new' } },
      priority: { name: 'Medium' },
      labels: [],
      ...fields,
    },
  };
}

function fakeJira(found: unknown[]) {
  fake(SITE, (url) => {
    if (url.endsWith('/rest/api/3/field')) {
      return [{ id: 'customfield_10016', name: 'Story Points', schema: { type: 'number' } }];
    }
    if (url.includes('/rest/api/3/project/')) return { key: 'ABC', name: 'Checkout' };
    if (url.endsWith('/search/approximate-count')) return { count: found.length };
    return { issues: found, isLast: true };
  });
}

describe('from Jira', () => {
  const jiraPath = (workspaceId: string, projectId: string) =>
    `/workspaces/${workspaceId}/projects/${projectId}/import/jira`;
  const access = {
    site: 'acme.atlassian.net',
    email: 'me@example.com',
    apiToken: 'atl-token',
    projectKey: 'abc',
  };

  test('previews the project, then imports with sub-tasks, links, points and comments; once', async () => {
    const { owner, workspace, project } = await setup();
    const { db } = await getHarness();
    await db
      .update(projects)
      .set({ estimateScale: 'points' })
      .where(and(eq(projects.id, project.id), eq(projects.workspaceId, workspace.id)));
    fakeJira([
      jiraIssue('1', 'Checkout fails', {
        priority: { name: 'Highest' },
        labels: ['payments'],
        assignee: { emailAddress: owner.email },
        customfield_10016: 8,
        issuelinks: [{ type: { name: 'Blocks', outward: 'blocks' }, outwardIssue: { id: '2' } }],
        comment: {
          comments: [
            {
              author: { displayName: 'Ana' },
              created: '2026-01-03T10:00:00.000+0000',
              body: {
                type: 'doc',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Seen it' }] }],
              },
            },
          ],
        },
      }),
      jiraIssue('2', 'Fix the form', {
        status: { name: 'Done', statusCategory: { key: 'done' } },
        resolution: { name: "Won't Do" },
        parent: { id: '1' },
        duedate: '2026-05-01',
      }),
    ]);
    const preview = await request(`${jiraPath(workspace.id, project.id)}/preview`, {
      method: 'POST',
      actor: owner,
      payload: access,
    });
    expect(preview.statusCode).toBe(200);
    expect(preview.json() as unknown).toEqual({ key: 'ABC', name: 'Checkout', issues: 2 });
    const basic = `Basic ${Buffer.from('me@example.com:atl-token').toString('base64')}`;
    expect(asked.every((a) => new Headers(a.init?.headers).get('authorization') === basic)).toBe(
      true,
    );

    const first = await request(jiraPath(workspace.id, project.id), {
      method: 'POST',
      actor: owner,
      payload: access,
    });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({
      created: 2,
      comments: 1,
      labelsCreated: 1,
      linked: 2,
      peopleNotMatched: 0,
    });
    const board = await boardOf(workspace.id, project.id);
    const fails = board.find((i) => i.title === 'Checkout fails')!;
    const form = board.find((i) => i.title === 'Fix the form')!;
    expect(fails).toMatchObject({ priority: 'URGENT', estimatePoints: 8, assigneeId: owner.id });
    expect(form).toMatchObject({ status: 'CANCELED', parentId: fails.id, dueOn: '2026-05-01' });
    const trail = await db
      .select({ payload: auditEvents.payload })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspace.id),
          eq(auditEvents.eventType, 'issues.imported'),
        ),
      );
    expect(trail.map((t) => t.payload).join('')).not.toContain('atl-token');

    const again = await request(jiraPath(workspace.id, project.id), {
      method: 'POST',
      actor: owner,
      payload: access,
    });
    expect(again.json()).toMatchObject({ created: 0, skipped: 2 });
  });

  test('a site that is not Jira Cloud is refused before anything is asked', async () => {
    fakeJira([]);
    const { owner, workspace, project } = await setup();
    for (const site of [
      'http://acme.atlassian.net',
      'https://internal.example',
      'https://127.0.0.1',
      'acme.atlassian.net.evil.example',
    ]) {
      const refused = await request(jiraPath(workspace.id, project.id), {
        method: 'POST',
        actor: owner,
        payload: { ...access, site },
      });
      expect(refused.statusCode).toBe(400);
      expect(refused.json().error).toBe('bad_site');
    }
    expect(asked).toHaveLength(0);
    const badKey = await request(jiraPath(workspace.id, project.id), {
      method: 'POST',
      actor: owner,
      payload: { ...access, projectKey: 'ABC" OR project != "X' },
    });
    expect(badKey.statusCode).toBe(400);
  });
});
