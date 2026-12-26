import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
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

/** A voice note on a comment: taken by its first bytes, kept as it came, served to members. */

beforeEach(resetDatabase);
afterAll(closeHarness);

const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));
const WEBM = new Uint8Array([
  0x1a,
  0x45,
  0xdf,
  0xa3,
  0x9f,
  0x42,
  0x86,
  0x81,
  0x01,
  0x42,
  0x82,
  0x84,
  ...ascii('webm'),
  0x42,
  0x87,
  0x81,
  0x04,
]);

async function setup() {
  const owner = await createActor('Owner');
  const workspace = await createWorkspace(owner);
  const project = await createProject(owner, workspace.id);
  const issue = (
    await request(`/workspaces/${workspace.id}/projects/${project.id}/issues`, {
      method: 'POST',
      actor: owner,
      payload: { title: 'Talked through' },
    })
  ).json().issue as { id: string };
  const comment = (
    await request(`/workspaces/${workspace.id}/issues/${issue.id}/comments`, {
      method: 'POST',
      actor: owner,
      payload: { body: 'The build is green now' },
    })
  ).json().comment as { id: string };
  return { owner, workspace, issue, comment };
}

async function attachVoice(
  actor: Actor,
  workspaceId: string,
  issueId: string,
  commentId: string,
  body: Uint8Array,
  type: string,
) {
  const { app } = await getHarness();
  return app.inject({
    method: 'POST',
    url: `/workspaces/${workspaceId}/issues/${issueId}/attachments?commentId=${commentId}&name=voice-note-12s.webm`,
    headers: { cookie: actor.cookie, 'content-type': type },
    payload: Buffer.from(body),
  });
}

describe('attaching a voice note', () => {
  test('kept as it came under its name, and served as sound with nosniff', async () => {
    const { owner, workspace, issue, comment } = await setup();
    const made = await attachVoice(owner, workspace.id, issue.id, comment.id, WEBM, 'audio/webm');
    expect(made.statusCode).toBe(201);
    const { attachment } = made.json();
    expect(attachment).toMatchObject({
      commentId: comment.id,
      contentType: 'audio/webm',
      name: 'voice-note-12s.webm',
      bytes: WEBM.byteLength,
      width: null,
      height: null,
    });

    const served = await request(attachment.url, { actor: owner });
    expect(served.statusCode).toBe(200);
    expect(served.headers['content-type']).toBe('audio/webm');
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect(served.headers['content-disposition']).toStartWith(
      'attachment; filename="voice-note-12s.webm"',
    );
    expect(new Uint8Array(served.rawPayload)).toEqual(WEBM);
  });

  test('refused: something that is not sound, whatever it says it is', async () => {
    const { owner, workspace, issue, comment } = await setup();
    const fake = await attachVoice(
      owner,
      workspace.id,
      issue.id,
      comment.id,
      new Uint8Array(ascii('<script>alert(1)</script>')),
      'audio/webm',
    );
    expect(fake.statusCode).toBe(400);
    expect(fake.json().error).toBe('unreadable_file');
  });

  test('only on your own comment', async () => {
    const { owner, workspace, issue, comment } = await setup();
    const other = await createActor('Other');
    await addMember(owner, workspace.id, other, 'MEMBER');
    const refused = await attachVoice(
      other,
      workspace.id,
      issue.id,
      comment.id,
      WEBM,
      'audio/webm',
    );
    expect(refused.statusCode).toBe(403);
  });
});
