import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  type Actor,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';
import { mcpFetch } from './mcp-harness.ts';

/**
 * The hand-off tools of the MCP server, driven by the SDK's own client as a
 * person's coding agent would: list what was handed to it, pick one up for
 * its brief, report (with or without a key), finish with a GitHub pull
 * request only. Another agent's tools see none of it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function connect(workspaceId: string, secret: string) {
  const client = new Client({ name: 'coding-agent', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(
    new URL(`http://mcp.internal/mcp/${workspaceId}`),
    { requestInit: { headers: { authorization: `Bearer ${secret}` } }, fetch: mcpFetch },
  );
  await client.connect(transport);
  return client;
}

type ToolAnswer = { isError?: boolean; content: { type: string; text: string }[] };
const parsed = (answer: unknown) => JSON.parse((answer as ToolAnswer).content[0]!.text);

async function addAgent(owner: Actor, workspaceId: string, name: string) {
  const created = await request(`/workspaces/${workspaceId}/agents`, {
    actor: owner,
    method: 'POST',
    payload: { name, role: 'MEMBER' },
  });
  const { agent, token } = created.json();
  return { id: agent.id as string, secret: token.secret as string };
}

describe('the hand-off tools', () => {
  test('list, pick up, report and finish, as the agent it was handed to', async () => {
    const owner = await createActor('Owner');
    const workspace = await createWorkspace(owner);
    const project = await createProject(owner, workspace.id, 'Web App');
    const issue = (
      await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
        method: 'POST',
        actor: owner,
        payload: { title: 'Fix the login redirect' },
      })
    ).json().issue as { id: string; key: string };
    const coder = await addAgent(owner, workspace.id, 'Coder');
    const other = await addAgent(owner, workspace.id, 'Other');
    const handed = await request(`/workspaces/${workspace.id}/issues/${issue.id}/handoffs`, {
      method: 'POST',
      actor: owner,
      payload: { agentId: coder.id, instructions: 'Keep it small' },
    });
    expect(handed.statusCode).toBe(201);

    const client = await connect(workspace.id, coder.secret);
    const listed = parsed(await client.callTool({ name: 'handoffs_list', arguments: {} }));
    expect(listed.handoffs).toHaveLength(1);
    const handoffId = listed.handoffs[0].id as string;
    expect(listed.handoffs[0]).toMatchObject({
      issueKey: issue.key,
      instructions: 'Keep it small',
    });

    const brief = parsed(
      await client.callTool({ name: 'handoff_pick_up', arguments: { handoffId } }),
    ).brief;
    expect(brief.issue.title).toBe('Fix the login redirect');
    expect(brief.handoff.branch).toBe(`robis/${issue.key}-fix-the-login-redirect`);

    const report = await client.callTool({
      name: 'handoff_report',
      arguments: { handoffId, note: 'Halfway there', idempotencyKey: 'mcp-report-1' },
    });
    expect((report as ToolAnswer).isError).toBeFalsy();
    // With no key, the server makes one: the note is still posted.
    const unkeyed = await client.callTool({
      name: 'handoff_report',
      arguments: { handoffId, note: 'Nearly done' },
    });
    expect((unkeyed as ToolAnswer).isError).toBeFalsy();
    expect(parsed(unkeyed).commentId).toBeString();

    // Another agent cannot see or touch it.
    const stranger = await connect(workspace.id, other.secret);
    expect(
      parsed(await stranger.callTool({ name: 'handoffs_list', arguments: {} })).handoffs,
    ).toEqual([]);
    const denied = await stranger.callTool({
      name: 'handoff_finish',
      arguments: { handoffId, summary: 'Not mine', idempotencyKey: 'mcp-finish-x' },
    });
    expect((denied as ToolAnswer).isError).toBe(true);
    expect(parsed(denied).status).toBe(404);
    await stranger.close();

    // Only a GitHub pull request is taken.
    const elsewhere = await client.callTool({
      name: 'handoff_finish',
      arguments: {
        handoffId,
        summary: 'Fixed it',
        pullRequestUrl: 'https://gitlab.com/acme/web/-/merge_requests/3',
      },
    });
    expect((elsewhere as ToolAnswer).isError).toBe(true);

    const finished = parsed(
      await client.callTool({
        name: 'handoff_finish',
        arguments: {
          handoffId,
          summary: 'Fixed it',
          pullRequestUrl: 'https://github.com/acme/web/pull/7#top',
        },
      }),
    );
    expect(finished.handoff).toMatchObject({
      status: 'done',
      summary: 'Fixed it',
      pullRequestUrl: 'https://github.com/acme/web/pull/7',
    });
    expect(
      parsed(await client.callTool({ name: 'handoffs_list', arguments: {} })).handoffs,
    ).toEqual([]);
    await client.close();
  });
});
