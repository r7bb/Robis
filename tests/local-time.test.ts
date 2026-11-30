import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { localTimeLine } from '@robis/web/lib/local-time.ts';
import {
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Local time, shared only by choice: a person's time zone is off until they
 * share it, then teammates see what time it is for them, until they stop.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

describe('sharing a time zone', () => {
  test('off until chosen; shared, teammates see it on profiles and the member list; stopped, gone', async () => {
    const sam = await createActor('Sam');
    const ada = await createActor('Ada');
    const workspace = await createWorkspace(ada);
    await addMember(ada, workspace.id, sam, 'MEMBER');
    const ws = `/workspaces/${workspace.id}`;
    const seen = async () => {
      const profile = (await request(`${ws}/people/${sam.id}`, { actor: ada })).json().profile;
      const member = (await request(`${ws}/members`, { actor: ada }))
        .json()
        .members.find((m: { userId: string }) => m.userId === sam.id);
      return [profile.localTimeZone, member.localTimeZone];
    };

    expect((await request('/auth/me', { actor: sam })).json().user.localTimeZone).toBeNull();
    expect(await seen()).toEqual([null, null]);

    const shared = await request('/auth/me/local-time', {
      method: 'PUT',
      actor: sam,
      payload: { timeZone: 'Europe/London' },
    });
    expect(shared.json() as unknown).toEqual({ localTimeZone: 'Europe/London' });
    expect(await seen()).toEqual(['Europe/London', 'Europe/London']);

    const refused = await request('/auth/me/local-time', {
      method: 'PUT',
      actor: sam,
      payload: { timeZone: 'Mars/Olympus' },
    });
    expect(refused.json().error).toBe('bad_time_zone');

    await request('/auth/me/local-time', {
      method: 'PUT',
      actor: sam,
      payload: { timeZone: null },
    });
    expect(await seen()).toEqual([null, null]);
  });
});

describe('saying it', () => {
  test('the time there, and whether it is the same day', () => {
    const now = new Date('2026-11-30T15:14:00Z');
    expect(localTimeLine('Europe/London', now, 'UTC')).toBe('15:14 for them');
    expect(localTimeLine('Asia/Tokyo', now, 'UTC')).toBe('00:14 tomorrow for them');
    expect(localTimeLine('America/Los_Angeles', now, 'Asia/Tokyo')).toBe(
      '07:14 yesterday for them',
    );
  });
});
