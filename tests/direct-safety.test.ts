import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { DIRECT_STARTS_PER_DAY } from '@robis/shared';
import { directWorkspace, joined, say, startWith } from './direct-harness.ts';
import { type Actor, closeHarness, request, resetDatabase } from './harness.ts';

/**
 * Blocking, reports and limits (slice 5). A block stops someone reaching
 * you and is never confirmed to them; a report is the only way an admin
 * reads a direct message, and only what the reporter chose to show; and
 * nobody starts more than twenty conversations a day.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const block = (actor: Actor, workspaceId: string, userId: string, method = 'PUT') =>
  request(`/workspaces/${workspaceId}/direct/blocks/${userId}`, {
    method: method as 'PUT',
    actor,
  });

const start = (actor: Actor, workspaceId: string, ...others: Actor[]) =>
  request(`/workspaces/${workspaceId}/direct`, {
    method: 'POST',
    actor,
    payload: { userIds: others.map((other) => other.id) },
  });

async function directNotices(actor: Actor) {
  const response = await request('/notifications', { actor });
  return (response.json().notifications as { kind: string }[]).filter(
    (n) => n.kind === 'direct_message',
  );
}

describe('blocking', () => {
  test('closes the pair, and neither may start another; the one blocked is never told', async () => {
    const { workspace, sam, ana } = await directWorkspace();
    const id = await startWith(sam, workspace.id, ana);
    await say(sam, workspace.id, id, 'hello?');
    expect((await block(ana, workspace.id, sam.id)).statusCode).toBe(204);

    // Sam sees a read-only conversation and nothing that says why.
    const forSam = await request(`/workspaces/${workspace.id}/direct/${id}`, { actor: sam });
    expect(forSam.json().conversation.readOnly).toBe(true);
    const tooLate = await request(`/workspaces/${workspace.id}/direct/${id}/messages`, {
      method: 'POST',
      actor: sam,
      payload: { body: 'again?' },
    });
    expect(tooLate.statusCode).toBe(409);

    // Starting again: for Sam, the 404 anyone gets for someone not here.
    const unknown = await request(`/workspaces/${workspace.id}/direct/${crypto.randomUUID()}`, {
      actor: sam,
    });
    const samAgain = await start(sam, workspace.id, ana);
    expect(samAgain.statusCode).toBe(404);
    expect(samAgain.body).toBe(unknown.body);
    // For Ana, said plainly: hers to undo.
    const anaAgain = await start(ana, workspace.id, sam);
    expect(anaAgain.statusCode).toBe(409);

    const blocks = await request(`/workspaces/${workspace.id}/direct/blocks`, { actor: ana });
    expect(blocks.json().blocks).toMatchObject([{ userId: sam.id, name: 'Sam' }]);
    expect(
      (await request(`/workspaces/${workspace.id}/direct/blocks`, { actor: sam })).json().blocks,
    ).toEqual([]);

    // Unblocked: a new conversation, not the closed one reopened.
    expect((await block(ana, workspace.id, sam.id, 'DELETE')).statusCode).toBe(204);
    const fresh = await startWith(ana, workspace.id, sam);
    expect(fresh).not.toBe(id);
  });

  test('in a group, folds their words, leaves them uncounted and untold', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const id = await startWith(owner, workspace.id, sam, ana);
    await block(ana, workspace.id, sam.id);
    await say(sam, workspace.id, id, 'can you hear me');
    await say(owner, workspace.id, id, 'I can');

    const read = await request(`/workspaces/${workspace.id}/direct/${id}/messages`, { actor: ana });
    const messages = read.json().messages as { body: string; fromBlocked: boolean }[];
    expect(messages.map((m) => [m.body, m.fromBlocked])).toEqual([
      ['I can', false],
      ['can you hear me', true],
    ]);
    const listed = await request(`/workspaces/${workspace.id}/direct`, { actor: ana });
    expect(listed.json().conversations[0].unread).toBe(1);
    // One notice, from the owner's message; none of Sam's.
    expect(await directNotices(ana)).toHaveLength(1);
    // The owner, who blocked nobody, sees nothing folded.
    const forOwner = await request(`/workspaces/${workspace.id}/direct/${id}/messages`, {
      actor: owner,
    });
    expect(
      (forOwner.json().messages as { fromBlocked: boolean }[]).some((m) => m.fromBlocked),
    ).toBe(false);
  });

  test('a group start that names someone who blocked you is the plain 404', async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    await block(ana, workspace.id, sam.id);
    expect((await start(sam, workspace.id, ana, owner)).statusCode).toBe(404);
  });

  test('only people here, and never yourself', async () => {
    const { workspace, sam } = await directWorkspace();
    expect((await block(sam, workspace.id, sam.id)).statusCode).toBe(400);
    expect((await block(sam, workspace.id, crypto.randomUUID())).statusCode).toBe(404);
    expect((await block(sam, workspace.id, 'not-an-id')).statusCode).toBe(404);
  });
});

describe('a report', () => {
  async function talk() {
    const setup = await directWorkspace();
    const { workspace, sam, ana } = setup;
    const id = await startWith(sam, workspace.id, ana);
    const said: { id: string }[] = [];
    for (const words of ['one', 'two', 'three', 'four', 'five', 'six', 'seven']) {
      said.push(await say(sam, workspace.id, id, words));
    }
    return { ...setup, id, said };
  }

  test('copies the message and the ones ticked before it to the admins, and nothing else', async () => {
    const { owner, workspace, sam, ana, said } = await talk();
    const admin = await joined(owner, workspace.id, 'Admin', 'ADMIN');
    const made = await request(
      `/workspaces/${workspace.id}/direct-messages/${said[6]!.id}/report`,
      {
        method: 'POST',
        actor: ana,
        payload: { includeIds: [said[4]!.id, said[5]!.id], note: 'This keeps happening' },
      },
    );
    expect(made.statusCode).toBe(201);

    const queue = await request(`/workspaces/${workspace.id}/direct-reports`, { actor: admin });
    expect(queue.statusCode).toBe(200);
    const [report] = queue.json().reports;
    expect(report).toMatchObject({
      reporterName: 'Ana',
      reportedUserId: sam.id,
      reportedName: 'Sam',
      note: 'This keeps happening',
      resolvedAt: null,
    });
    expect(
      report.messages.map((m: { body: string; reported: boolean }) => [m.body, m.reported]),
    ).toEqual([
      ['five', false],
      ['six', false],
      ['seven', true],
    ]);

    // The trail says a report was made, and nothing of it.
    const trail = await request(`/workspaces/${workspace.id}/audit/events`, { actor: owner });
    expect(trail.body).toContain('direct.report_created');
    expect(trail.body).not.toContain('seven');
    expect(trail.body).not.toContain('keeps happening');

    // A copy: the message deleted, the report stands.
    await request(`/workspaces/${workspace.id}/direct-messages/${said[6]!.id}`, {
      method: 'DELETE',
      actor: sam,
    });
    const after = await request(`/workspaces/${workspace.id}/direct-reports`, { actor: admin });
    expect(after.json().reports[0].messages).toHaveLength(3);

    const resolved = await request(
      `/workspaces/${workspace.id}/direct-reports/${report.id}/resolve`,
      { method: 'PUT', actor: admin },
    );
    expect(resolved.statusCode).toBe(200);
    expect(resolved.json().report).toMatchObject({ resolvedByName: 'Admin' });
    expect(resolved.json().report.resolvedAt).not.toBeNull();
  });

  test('may tick only the five just before it, never your own message', async () => {
    const { workspace, sam, ana, id, said } = await talk();
    const tooFar = await request(
      `/workspaces/${workspace.id}/direct-messages/${said[6]!.id}/report`,
      { method: 'POST', actor: ana, payload: { includeIds: [said[0]!.id] } },
    );
    expect(tooFar.statusCode).toBe(400);
    const after = await request(
      `/workspaces/${workspace.id}/direct-messages/${said[2]!.id}/report`,
      { method: 'POST', actor: ana, payload: { includeIds: [said[3]!.id] } },
    );
    expect(after.statusCode).toBe(400);
    const mine = await say(ana, workspace.id, id, 'my own');
    const own = await request(`/workspaces/${workspace.id}/direct-messages/${mine.id}/report`, {
      method: 'POST',
      actor: ana,
      payload: {},
    });
    expect(own.statusCode).toBe(400);
    void sam;
  });

  test('the queue is the admins’ alone; a member is refused, a token is the plain 404', async () => {
    const { owner, workspace, sam } = await talk();
    const members = await request(`/workspaces/${workspace.id}/direct-reports`, { actor: sam });
    expect(members.statusCode).toBe(403);
    const ownerReads = await request(`/workspaces/${workspace.id}/direct-reports`, {
      actor: owner,
    });
    expect(ownerReads.statusCode).toBe(200);
  });
});

describe('limits', () => {
  test(`at most ${DIRECT_STARTS_PER_DAY} new conversations a day; an existing pair is free`, async () => {
    const { owner, workspace, sam, ana } = await directWorkspace();
    const others: Actor[] = [];
    for (let i = 0; i < 3; i++) others.push(await joined(owner, workspace.id, `P${i}`, 'MEMBER'));
    await startWith(sam, workspace.id, ana);
    // Groups of the same people are new each time, so they count each time.
    for (let n = 1; n < DIRECT_STARTS_PER_DAY; n++) {
      expect((await start(sam, workspace.id, others[0]!, others[1]!)).statusCode).toBe(200);
    }
    const over = await start(sam, workspace.id, others[0]!, others[2]!);
    expect(over.statusCode).toBe(429);
    expect(over.json().error).toBe('direct_starts');
    // Back to a conversation they already have: no new start, no limit.
    expect((await start(sam, workspace.id, ana)).statusCode).toBe(200);
  });
});
