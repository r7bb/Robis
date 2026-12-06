import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  type Actor,
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

beforeEach(resetDatabase);
afterAll(closeHarness);

async function setup() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const issue = (
    await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Crash on start' },
    })
  ).json().issue as { id: string };
  return { owner, workspace, issue };
}

async function attach(
  actor: Actor,
  workspaceId: string,
  issueId: string,
  body: string | Uint8Array,
  type: string,
  name?: string,
) {
  const { app } = await getHarness();
  return app.inject({
    method: 'POST',
    url: `/workspaces/${workspaceId}/issues/${issueId}/attachments${name ? `?name=${encodeURIComponent(name)}` : ''}`,
    headers: { cookie: actor.cookie, 'content-type': type },
    payload: typeof body === 'string' ? Buffer.from(body) : Buffer.from(body),
  });
}

describe('attaching a text file', () => {
  test('a log is kept as it came, named, and downloaded as UTF-8 text', async () => {
    const { owner, workspace, issue } = await setup();
    const log = '12:00 started\n12:01 failed: café not found ☕\n';
    const made = await attach(owner, workspace.id, issue.id, log, 'text/plain', 'app.log');
    expect(made.statusCode).toBe(201);
    const { attachment } = made.json();
    expect(attachment).toMatchObject({
      contentType: 'text/plain',
      name: 'app.log',
      width: null,
      height: null,
    });

    const served = await request(attachment.url, { actor: owner });
    expect(served.statusCode).toBe(200);
    expect(served.headers['content-type']).toBe('text/plain; charset=utf-8');
    expect(served.headers['content-disposition']).toStartWith('attachment; filename="app.log"');
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect(served.body).toBe(log);
  });

  test('a CSV sent as anything is known by its name', async () => {
    const { owner, workspace, issue } = await setup();
    const made = await attach(owner, workspace.id, issue.id, 'a,b\n1,2\n', 'text/csv', 'sales.csv');
    expect(made.json().attachment).toMatchObject({ contentType: 'text/csv', name: 'sales.csv' });
  });

  test('refused: a binary file named .txt, and text that is not UTF-8', async () => {
    const { owner, workspace, issue } = await setup();
    const binary = await attach(
      owner,
      workspace.id,
      issue.id,
      new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x00, 0x01]),
      'text/plain',
      'notes.txt',
    );
    expect(binary.statusCode).toBe(400);
    expect(binary.json().error).toBe('unreadable_file');
    const latin = await attach(
      owner,
      workspace.id,
      issue.id,
      new Uint8Array([0x63, 0x61, 0x66, 0xe9]),
      'text/plain',
      'old.txt',
    );
    expect(latin.statusCode).toBe(400);
  });
});
