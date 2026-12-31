import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { workspaceMembers } from '@robis/database';
import { and, eq } from 'drizzle-orm';
import {
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Courses are gone, but a seat may still be marked as a course's observer.
 * The team agreed only to an observer who saw counts, so that seat opens
 * nothing: the workspace is not listed for them and its routes answer not
 * found, as for a stranger. An admin can remove the seat, which needs no
 * course to exist. Nothing is deleted on its own.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

async function markedObserver() {
  const owner = await createActor('Owner');
  const observer = await createActor('Observer');
  const workspace = await createWorkspace(owner, 'Harbour Trust');
  await addMember(owner, workspace.id, observer, 'GUEST');
  const { ownerDb } = await getHarness();
  await ownerDb
    .update(workspaceMembers)
    .set({ observerSince: new Date() })
    .where(
      and(eq(workspaceMembers.workspaceId, workspace.id), eq(workspaceMembers.userId, observer.id)),
    );
  return { owner, observer, workspace };
}

describe('a seat still marked as a course’s observer', () => {
  test('opens nothing: not listed, and the workspace answers not found', async () => {
    const { observer, workspace } = await markedObserver();
    const listed = await request('/workspaces', { actor: observer });
    expect(listed.statusCode).toBe(200);
    expect(listed.json().workspaces).toEqual([]);
    const opened = await request(`/workspaces/${workspace.id}/members`, { actor: observer });
    expect(opened.statusCode).toBe(404);
  });

  test('an ordinary guest still gets in, and an admin can remove the marked seat', async () => {
    const { owner, observer, workspace } = await markedObserver();
    const guest = await createActor('Guest');
    await addMember(owner, workspace.id, guest, 'GUEST');
    expect(
      (await request(`/workspaces/${workspace.id}/members`, { actor: guest })).statusCode,
    ).toBe(200);
    const removed = await request(`/workspaces/${workspace.id}/members/${observer.id}`, {
      method: 'DELETE',
      actor: owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
  });
});
