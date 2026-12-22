import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Your own days away: yours alone to set, each once and in order, and seen
 * by the members of workspaces you share from yesterday on, never older.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const DAY_MS = 86_400_000;
const dayFrom = (offset: number) =>
  new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);

describe('time off', () => {
  test('you set your days away, each once and in order, and read them back', async () => {
    const me = await createActor('Ana');
    const set = await request('/me/time-off', {
      method: 'PUT',
      actor: me,
      payload: { days: ['2027-01-08', '2027-01-06', '2027-01-08'] },
    });
    expect(set.statusCode).toBe(200);
    expect(set.json<{ days: string[] }>().days).toEqual(['2027-01-06', '2027-01-08']);

    const read = await request('/me/time-off', { actor: me });
    expect(read.json<{ days: string[] }>().days).toEqual(['2027-01-06', '2027-01-08']);
  });

  test('teammates see the days ahead, not the past; guests and outsiders do not', async () => {
    const ana = await createActor('Ana');
    const ben = await createActor('Ben');
    const workspace = await createWorkspace(ana);
    await addMember(ana, workspace.id, ben, 'MEMBER');
    const ahead = [dayFrom(3), dayFrom(4)];
    const set = await request('/me/time-off', {
      method: 'PUT',
      actor: ana,
      payload: { days: [dayFrom(-10), ...ahead] },
    });
    // A past day is dropped as it is saved, so it never fills the list.
    expect(set.json<{ days: string[] }>().days).toEqual(ahead);

    type Listed = { members: { name: string; timeOff: string[] }[] };
    const list = await request(`/workspaces/${workspace.id}/members`, { actor: ben });
    const members = list.json<Listed>().members;
    expect(members.find((m) => m.name === 'Ana')?.timeOff).toEqual(ahead);
    expect(members.find((m) => m.name === 'Ben')?.timeOff).toEqual([]);

    // A guest is not told who is away.
    const guest = await createActor('Gus');
    await addMember(ana, workspace.id, guest, 'GUEST');
    const seen = await request(`/workspaces/${workspace.id}/members`, { actor: guest });
    expect(seen.json<Listed>().members.find((m) => m.name === 'Ana')?.timeOff).toEqual([]);

    const stranger = await createActor('Cleo');
    const refused = await request(`/workspaces/${workspace.id}/members`, { actor: stranger });
    expect(refused.statusCode).toBe(404);
  });

  test('a day that is not one, too many days, or no session are refused', async () => {
    const me = await createActor('Ana');
    const put = (days: unknown) =>
      request('/me/time-off', { method: 'PUT', actor: me, payload: { days } });
    expect((await put(['2027-02-30'])).statusCode).toBe(400);
    expect((await put(['soon'])).statusCode).toBe(400);
    expect((await put(Array.from({ length: 61 }, (_, i) => dayFrom(i)))).statusCode).toBe(400);
    expect((await request('/me/time-off')).statusCode).toBe(401);
  });
});
