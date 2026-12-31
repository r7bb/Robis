import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { auditEvents, surveyPeople } from '@robis/database';
import { dayBefore, SURVEYS_OPEN_MAX, seatToday } from '@robis/shared';
import { eq } from 'drizzle-orm';
import {
  closeHarness,
  getHarness,
  request,
  resetDatabase,
  turnOnOrganizationMode,
} from './harness.ts';
import { addSeat } from './resolutions-setup.ts';
import {
  act,
  answer,
  closingPassed,
  create,
  names,
  noticesOf,
  opened,
  read,
  type Survey,
  surveyBody,
  team,
} from './surveys-fixture.ts';

/**
 * Surveys: who may open one, what a new one must hold, and who it asks:
 * every member, the holders of voting seats today, or chosen members, the
 * list fixed when it opens. Guests and agents take no part; another
 * workspace finds nothing.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const askedIds = async (surveyId: string) => {
  const { ownerDb } = await getHarness();
  const rows = await ownerDb
    .select({ userId: surveyPeople.userId })
    .from(surveyPeople)
    .where(eq(surveyPeople.surveyId, surveyId));
  return rows.map((row) => row.userId).sort();
};

const sorted = (...ids: string[]) => [...ids].sort();

describe('opening a survey', () => {
  test('keeps its questions in order and asks every member, never a guest or an agent', async () => {
    const s = await team();
    const survey = await opened(s, surveyBody({ intro: '  A short look at how we work.  ' }));
    expect(survey).toMatchObject({
      title: 'Board self-evaluation',
      intro: 'A short look at how we work.',
      audience: 'everyone',
      state: 'open',
      closesOn: '2099-01-31',
      createdByName: 'Olive Owner',
      canManage: true,
      progress: { answered: 0, total: 6 },
      me: { asked: true, answeredOn: null },
      results: null,
    });
    expect(survey.questions.map((q) => [q.position, q.kind, q.prompt])).toEqual([
      [0, 'rating', 'Papers arrive in good time.'],
      [1, 'text', 'What should the board do more of?'],
    ]);
    expect(await askedIds(survey.id)).toEqual(
      sorted(s.owner.id, s.admin.id, s.ana.id, s.ben.id, s.cy.id, s.dee.id),
    );
    expect(names(survey)).toEqual(['Adam Admin', 'Ana', 'Ben', 'Cy', 'Dee', 'Olive Owner']);
  });

  test.each([
    ['no questions', { questions: [] }],
    [
      '21 questions',
      {
        questions: Array.from({ length: 21 }, (_, i) => ({ kind: 'rating', prompt: `Q${i}` })),
      },
    ],
    ['a blank title', { title: '   ' }],
    ['a title over 200 characters', { title: 'x'.repeat(201) }],
    ['a prompt over 300 characters', { questions: [{ kind: 'rating', prompt: 'x'.repeat(301) }] }],
    ['an unknown kind of question', { questions: [{ kind: 'choice', prompt: 'Which?' }] }],
    ['an unknown field', { colour: 'red' }],
    [
      'an unknown field on a question',
      { questions: [{ kind: 'text', prompt: 'Why?', hint: 'x' }] },
    ],
    ['chosen people without anyone named', { audience: 'chosen' }],
    ['people named without choosing them', { userIds: ['00000000-0000-4000-8000-000000000000'] }],
    ['an unknown audience', { audience: 'guests' }],
  ])('refuses %s', async (_name, change) => {
    const s = await team();
    const made = await create(s, s.owner, surveyBody(change));
    expect(made.statusCode).toBe(400);
  });

  test('takes 20 questions, and today as its closing day, but never a day gone by', async () => {
    const s = await team();
    const twenty = Array.from({ length: 20 }, (_, i) => ({ kind: 'rating', prompt: `Q${i}` }));
    expect((await create(s, s.owner, surveyBody({ questions: twenty }))).statusCode).toBe(201);
    expect((await create(s, s.owner, surveyBody({ closesOn: seatToday() }))).statusCode).toBe(201);
    const past = await create(s, s.owner, surveyBody({ closesOn: dayBefore(seatToday()) }));
    expect(past.statusCode).toBe(400);
    expect(past.json().error).toBe('closing_day');
  });

  test('is in the trail, and tells each person asked but its maker', async () => {
    const s = await team();
    const survey = await opened(s, surveyBody(), s.admin);
    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ eventType: auditEvents.eventType, actorId: auditEvents.actorId })
      .from(auditEvents)
      .where(eq(auditEvents.entityId, survey.id));
    expect(trail).toEqual([{ eventType: 'survey.created', actorId: s.admin.id }]);
    expect(await noticesOf(s.ana.id)).toEqual([
      {
        surveyId: survey.id,
        title: 'Board self-evaluation',
        change: 'survey_open',
        closesOn: '2099-01-31',
      },
    ]);
    expect(await noticesOf(s.admin.id)).toEqual([]);
    expect(await noticesOf(s.guest.id)).toEqual([]);
  });

  test('tells nobody who turned survey notices off', async () => {
    const s = await team();
    for (const channel of ['in_app', 'email', 'push']) {
      const off = await request('/me/notification-settings', {
        method: 'PUT',
        actor: s.ben,
        payload: { kind: 'survey', channel, enabled: false },
      });
      expect(off.statusCode).toBe(200);
    }
    await opened(s);
    expect(await noticesOf(s.ben.id)).toEqual([]);
    expect(await noticesOf(s.ana.id)).toHaveLength(1);
  });
});

describe('who may open, read and manage surveys', () => {
  test.each([
    ['an owner', 'owner', 201],
    ['an admin', 'admin', 201],
    ['a member', 'ana', 403],
    ['a guest', 'guest', 403],
    ['a stranger', 'stranger', 404],
  ] as const)('%s opening one gets %i', async (_name, who, status) => {
    const s = await team();
    expect((await create(s, s[who])).statusCode).toBe(status);
  });

  test('an agent may neither open, read nor answer one', async () => {
    const s = await team();
    const survey = await opened(s);
    expect((await create(s, { headers: s.agent })).statusCode).toBe(403);
    expect((await request(`${s.ws}/surveys`, { headers: s.agent })).statusCode).toBe(403);
    expect((await request(`${s.ws}/surveys/${survey.id}`, { headers: s.agent })).statusCode).toBe(
      403,
    );
    const sent = await answer(s, { headers: s.agent }, survey.id, []);
    expect(sent.statusCode).toBe(403);
    // A token is the workspace's: outside it, Your day has nothing for an agent.
    expect((await request('/me/surveys', { headers: s.agent })).json().surveys ?? []).toEqual([]);
  });

  test('a guest reads no surveys; a member lists only those they are asked', async () => {
    const s = await team();
    const all = await opened(s);
    const some = await opened(s, surveyBody({ audience: 'chosen', userIds: [s.ben.id] }));
    expect((await request(`${s.ws}/surveys`, { actor: s.guest })).statusCode).toBe(403);
    const anas = (await request(`${s.ws}/surveys`, { actor: s.ana })).json();
    expect(anas.canManage).toBe(false);
    expect(anas.surveys.map((x: Survey) => x.id)).toEqual([all.id]);
    expect(anas.surveys[0].progress).toBeNull();
    expect((await request(`${s.ws}/surveys/${some.id}`, { actor: s.ana })).statusCode).toBe(404);
    const admins = (await request(`${s.ws}/surveys`, { actor: s.admin })).json();
    expect(admins.surveys).toHaveLength(2);
    expect(admins.surveys.find((x: Survey) => x.id === some.id).progress).toEqual({
      answered: 0,
      total: 1,
    });
  });

  test('a member may neither remind nor close one', async () => {
    const s = await team();
    const survey = await opened(s);
    expect((await act(s, s.ana, survey.id, 'remind')).statusCode).toBe(403);
    expect((await act(s, s.ana, survey.id, 'close')).statusCode).toBe(403);
  });

  test('another workspace finds nothing, even its owner', async () => {
    const s = await team();
    const survey = await opened(s);
    const elsewhere = { ws: s.elsewhere };
    expect(
      (await request(`${s.elsewhere}/surveys/${survey.id}`, { actor: s.stranger })).statusCode,
    ).toBe(404);
    expect((await act(elsewhere, s.stranger, survey.id, 'close')).statusCode).toBe(404);
    expect((await request(`${s.ws}/surveys/${survey.id}`, { actor: s.stranger })).statusCode).toBe(
      404,
    );
    expect((await request(`${s.ws}/surveys/not-a-uuid`, { actor: s.owner })).statusCode).toBe(404);
  });
});

describe('who a survey asks', () => {
  test('chosen people: members named, never a guest, an agent or someone from elsewhere', async () => {
    const s = await team();
    const survey = await opened(
      s,
      surveyBody({ audience: 'chosen', userIds: [s.ana.id, s.ben.id] }),
    );
    expect(await askedIds(survey.id)).toEqual(sorted(s.ana.id, s.ben.id));
    expect(survey.me.asked).toBe(false);
    for (const outsider of [s.guest.id, s.stranger.id]) {
      const refused = await create(
        s,
        s.owner,
        surveyBody({ audience: 'chosen', userIds: [s.ana.id, outsider] }),
      );
      expect(refused.statusCode).toBe(400);
      expect(refused.json().error).toBe('person_not_found');
    }
  });

  test('voting seats: the people holding one today, once each', async () => {
    const s = await team();
    await turnOnOrganizationMode(s.owner, s.workspaceId);
    await addSeat(s.ws, s.owner, 'Chair', true, s.ana);
    await addSeat(s.ws, s.owner, 'Treasurer', true, s.ben);
    await addSeat(s.ws, s.owner, 'Vice chair', true, s.ben);
    await addSeat(s.ws, s.owner, 'Archivist', false, s.cy);
    const survey = await opened(s, surveyBody({ audience: 'voting_seats' }));
    expect(await askedIds(survey.id)).toEqual(sorted(s.ana.id, s.ben.id));
    expect(survey.progress).toEqual({ answered: 0, total: 2 });
  });

  test('keeps at most 10 open at once, and a closed or run-out one frees a place', async () => {
    const s = await team();
    const ids: string[] = [];
    for (let i = 0; i < SURVEYS_OPEN_MAX; i += 1) {
      ids.push((await opened(s, surveyBody({ title: `Survey ${i + 1}` }))).id);
    }
    const over = await create(s, s.owner, surveyBody({ title: 'One more' }));
    expect(over.statusCode).toBe(409);
    expect(over.json().error).toBe('too_many_open');
    expect(await noticesOf(s.ana.id)).toHaveLength(SURVEYS_OPEN_MAX);
    const [first, second] = ids as [string, string];
    expect((await act(s, s.owner, first, 'close')).statusCode).toBe(200);
    expect((await create(s, s.owner, surveyBody({ title: 'In its place' }))).statusCode).toBe(201);
    expect((await create(s, s.owner, surveyBody())).statusCode).toBe(409);
    await closingPassed(second);
    expect((await create(s, s.owner, surveyBody())).statusCode).toBe(201);
  });

  test('voting seats with nobody holding one is refused', async () => {
    const s = await team();
    const made = await create(s, s.owner, surveyBody({ audience: 'voting_seats' }));
    expect(made.statusCode).toBe(409);
    expect(made.json().error).toBe('nobody_to_ask');
  });

  test('is fixed when it opens: someone who joins later is not asked', async () => {
    const s = await team();
    const survey = await opened(s, surveyBody({ audience: 'chosen', userIds: [s.ana.id] }));
    const later = await opened(s);
    expect((await read(s, s.owner, survey.id)).progress).toEqual({ answered: 0, total: 1 });
    expect((await read(s, s.owner, later.id)).progress?.total).toBe(6);
  });

  test('someone who leaves drops out of the waiting count and the names', async () => {
    const s = await team();
    const survey = await opened(s);
    const removed = await request(`${s.ws}/members/${s.dee.id}`, {
      method: 'DELETE',
      actor: s.owner,
    });
    expect(removed.statusCode).toBeLessThan(300);
    const now = await read(s, s.owner, survey.id);
    expect(now.progress).toEqual({ answered: 0, total: 5 });
    expect(names(now)).not.toContain('Dee');
  });
});
