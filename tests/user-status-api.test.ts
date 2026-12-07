import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { users } from '@robis/database';
import { eq } from 'drizzle-orm';
import {
  addMember,
  closeHarness,
  createActor,
  createWorkspace,
  getHarness,
  request,
  resetDatabase,
} from './harness.ts';

beforeEach(resetDatabase);
afterAll(closeHarness);

type Status = { emoji: string; text: string; until: string | null } | null;
type StatusAnswer = { status: Status };
type MeAnswer = { user: { status: Status } };
type MembersAnswer = { members: { userId: string; status: Status }[] };
type ProfileAnswer = { profile?: { status: Status }; person?: { status: Status } };

const HOUR_MS = 60 * 60 * 1000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR_MS).toISOString();

describe('your status', () => {
  test('none at first; set, it shows as yours; cleared, none again', async () => {
    const me = await createActor('Me');
    const mine = async () => ((await request('/auth/me', { actor: me })).json() as MeAnswer).user;
    expect((await mine()).status).toBeNull();

    const until = inHours(1);
    const set = await request('/auth/me/status', {
      method: 'PUT',
      actor: me,
      payload: { emoji: '🗓️', text: '  In a meeting ', until },
    });
    expect(set.statusCode).toBe(200);
    const expected = { emoji: '🗓️', text: 'In a meeting', until };
    expect((set.json() as StatusAnswer).status).toEqual(expected);
    expect((await mine()).status).toEqual(expected);

    const cleared = await request('/auth/me/status', { method: 'DELETE', actor: me });
    expect((cleared.json() as StatusAnswer).status).toBeNull();
    expect((await mine()).status).toBeNull();
  });

  test('teammates see it in the member list and on the profile', async () => {
    const me = await createActor('Me');
    const mate = await createActor('Mate');
    const workspace = await createWorkspace(me);
    await addMember(me, workspace.id, mate, 'MEMBER');
    await request('/auth/me/status', {
      method: 'PUT',
      actor: me,
      payload: { emoji: '🌴', text: 'On holiday', until: null },
    });

    const listed = (
      await request(`/workspaces/${workspace.id}/members`, { actor: mate })
    ).json() as MembersAnswer;
    expect(listed.members.find((member) => member.userId === me.id)?.status).toEqual({
      emoji: '🌴',
      text: 'On holiday',
      until: null,
    });
    expect(listed.members.find((member) => member.userId === mate.id)?.status).toBeNull();

    const profile = (
      await request(`/workspaces/${workspace.id}/people/${me.id}`, { actor: mate })
    ).json() as ProfileAnswer;
    expect((profile.profile ?? profile.person)?.status?.text).toBe('On holiday');
  });

  test('a status past its time is shown to nobody', async () => {
    const me = await createActor('Me');
    await request('/auth/me/status', {
      method: 'PUT',
      actor: me,
      payload: { emoji: '🚌', text: 'Commuting', until: inHours(1) },
    });
    // Its time passes.
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(users)
      .set({ statusUntil: new Date(Date.now() - 1000) })
      .where(eq(users.id, me.id));
    const answer = (await request('/auth/me', { actor: me })).json() as MeAnswer;
    expect(answer.user.status).toBeNull();
  });

  test('refused: empty, not an emoji, too long, a time passed or too far, signed out', async () => {
    const me = await createActor('Me');
    const put = (payload: unknown) =>
      request('/auth/me/status', { method: 'PUT', actor: me, payload });
    expect((await put({ emoji: '', text: '   ', until: null })).statusCode).toBe(400);
    expect((await put({ emoji: 'hi', text: 'Hello', until: null })).statusCode).toBe(400);
    expect((await put({ emoji: '😀 any text', text: 'Hi', until: null })).statusCode).toBe(400);
    expect((await put({ emoji: '🎧🎧', text: 'Hi', until: null })).statusCode).toBe(400);
    expect((await put({ emoji: '🎧', text: 'x'.repeat(81), until: null })).statusCode).toBe(400);
    expect((await put({ emoji: '🎧', text: 'Focus', until: inHours(-1) })).statusCode).toBe(400);
    expect((await put({ emoji: '🎧', text: 'Focus', until: inHours(24 * 61) })).statusCode).toBe(
      400,
    );
    expect((await put({ emoji: '🎧', text: 'Focus', until: 'tomorrow' })).statusCode).toBe(400);
    expect(
      (
        await request('/auth/me/status', {
          method: 'PUT',
          payload: { emoji: '🎧', text: '', until: null },
        })
      ).statusCode,
    ).toBe(401);
  });

  test('words alone, a flag, a keycap, a skin tone or a joined family are fine', async () => {
    const me = await createActor('Me');
    const put = (payload: unknown) =>
      request('/auth/me/status', { method: 'PUT', actor: me, payload });
    expect((await put({ emoji: '', text: 'Back at 3', until: null })).statusCode).toBe(200);
    expect((await put({ emoji: '🇬🇧', text: 'Working from London', until: null })).statusCode).toBe(
      200,
    );
    expect((await put({ emoji: '1️⃣', text: 'First day', until: null })).statusCode).toBe(200);
    expect((await put({ emoji: '👍🏽', text: 'On it', until: null })).statusCode).toBe(200);
    expect((await put({ emoji: '👨‍👩‍👧', text: 'Family day', until: null })).statusCode).toBe(200);
  });
});
