import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  type Actor,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Asked for again: a board says, per issue, how many issues from triage
 * (on any of the workspace's boards) were marked a copy of it, so the work
 * people keep asking for stands out on its card.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function setUp() {
  const owner = await createActor('Owner');
  const outsider = await createActor('Outsider');
  const workspace = await createWorkspace(owner);
  const web = await createProject(owner, workspace.id, 'Web');
  const help = await createProject(owner, workspace.id, 'Help desk');
  const ws = `/workspaces/${workspace.id}`;
  const made = await request(`${ws}/agents`, {
    method: 'POST',
    actor: owner,
    payload: { name: 'Intake bot', role: 'MEMBER' },
  });
  const bot = { authorization: `Bearer ${made.json().token.secret}` };
  for (const board of [web, help]) {
    await request(`${ws}/projects/${board.id}`, {
      method: 'PATCH',
      actor: owner,
      payload: { triageEnabled: true },
    });
  }
  const file = async (projectId: string, title: string, by: 'owner' | 'bot') => {
    const response = await request(`${ws}/projects/${projectId}/issues`, {
      method: 'POST',
      ...(by === 'owner' ? { actor: owner } : { headers: bot }),
      payload: { title },
    });
    expect(response.statusCode).toBe(201);
    return response.json().issue as { id: string };
  };
  const markCopy = async (issueId: string, duplicateOfId: string) => {
    const response = await request(`${ws}/issues/${issueId}/triage/duplicate`, {
      method: 'POST',
      actor: owner,
      payload: { duplicateOfId },
    });
    expect(response.statusCode).toBe(200);
  };
  const askedFor = (projectId: string, actor: Actor = owner) =>
    request(`${ws}/projects/${projectId}/asked-for`, { actor });
  return { owner, outsider, workspace, web, help, file, markCopy, askedFor };
}

describe('asked for again', () => {
  test('counts the copies of each issue on the board, from any board’s triage', async () => {
    const { web, help, file, markCopy, askedFor } = await setUp();
    const dark = await file(web.id, 'Dark mode', 'owner');
    const export_ = await file(web.id, 'Export to CSV', 'owner');
    await file(web.id, 'Nobody asked twice', 'owner');
    await markCopy((await file(web.id, 'Please add dark mode', 'bot')).id, dark.id);
    await markCopy((await file(help.id, 'Night theme?', 'bot')).id, dark.id);
    await markCopy((await file(help.id, 'CSV download', 'bot')).id, export_.id);

    const response = await askedFor(web.id);
    expect(response.statusCode).toBe(200);
    const counts = (response.json() as { counts: { issueId: string; count: number }[] }).counts;
    expect(new Map(counts.map((c) => [c.issueId, c.count]))).toEqual(
      new Map([
        [dark.id, 2],
        [export_.id, 1],
      ]),
    );
    // The other board's own issues were asked for by nobody.
    expect((await askedFor(help.id)).json() as unknown).toEqual({ counts: [] });
  });

  test('is for members only, and a board id that is not one is simply nothing', async () => {
    const { owner, outsider, workspace, web, askedFor } = await setUp();
    expect((await askedFor(web.id, outsider)).statusCode).toBe(404);
    expect((await askedFor('not-a-board')).json() as unknown).toEqual({ counts: [] });
    // Another workspace's board, asked about through this one, shows nothing of it.
    const other = await createActor('Other');
    const theirs = await createWorkspace(other);
    const elsewhere = await createProject(other, theirs.id, 'Theirs');
    const crossed = await request(
      `/workspaces/${workspace.id}/projects/${elsewhere.id}/asked-for`,
      {
        actor: owner,
      },
    );
    expect(crossed.json() as unknown).toEqual({ counts: [] });
  });
});
