import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  auditEvents,
  surveyAnswers,
  surveyPeople,
  surveyQuestions,
  surveys,
} from '@robis/database';
import { seatToday } from '@robis/shared';
import { and, eq, sql } from 'drizzle-orm';
import { closeHarness, getHarness, refusal, request, resetDatabase } from './harness.ts';
import {
  act,
  answer,
  answered,
  closingPassed,
  names,
  noticesOf,
  opened,
  read,
  type Survey,
  surveyBody,
  team,
} from './surveys-fixture.ts';

/**
 * Answering a survey, and what its results show: each person asked
 * answers once, while it is open; answers are kept without a name; results
 * are totals, shown from three answers, to owners and admins at any time
 * and to the people asked once it has closed.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const rated = (survey: Survey) => survey.questions[0]!.id;
const written = (survey: Survey) => survey.questions[1]!.id;

describe('answering', () => {
  test('once: the day is kept, the count goes up, and a second time is refused', async () => {
    const s = await team();
    const survey = await opened(s);
    const after = await answered(s, s.ana, survey, 4, 'More time on strategy.');
    expect(after.me).toEqual({ asked: true, answeredOn: seatToday() });
    expect(after.progress).toBeNull();
    const again = await answer(s, s.ana, survey.id, [{ questionId: rated(survey), rating: 2 }]);
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('already_answered');
    const managed = await read(s, s.owner, survey.id);
    expect(managed.progress).toEqual({ answered: 1, total: 6 });
    expect(names(managed)).not.toContain('Ana');
  });

  test.each([
    ['words for a rating question', (v: Survey) => [{ questionId: rated(v), text: 'Yes' }]],
    [
      'a rating for a written question',
      (v: Survey) => [
        { questionId: rated(v), rating: 3 },
        { questionId: written(v), rating: 3 },
      ],
    ],
    ['the required question left out', (v: Survey) => [{ questionId: written(v), text: 'Hm' }]],
    ['nothing at all', () => []],
    [
      'a question of another survey',
      () => [{ questionId: '00000000-0000-4000-8000-000000000000', rating: 3 }],
    ],
  ])('refuses %s as bad_answers', async (_name, answers) => {
    const s = await team();
    const survey = await opened(s);
    const sent = await answer(s, s.ana, survey.id, answers(survey));
    expect(sent.statusCode).toBe(400);
    expect(sent.json().error).toBe('bad_answers');
    expect((await read(s, s.ana, survey.id)).me.answeredOn).toBeNull();
  });

  test.each([
    ['a rating of 6', (v: Survey) => [{ questionId: rated(v), rating: 6 }]],
    ['a rating of 0', (v: Survey) => [{ questionId: rated(v), rating: 0 }]],
    ['a rating of 2.5', (v: Survey) => [{ questionId: rated(v), rating: 2.5 }]],
    ['both a rating and words', (v: Survey) => [{ questionId: rated(v), rating: 3, text: 'x' }]],
    [
      'one question twice',
      (v: Survey) => [
        { questionId: rated(v), rating: 3 },
        { questionId: rated(v), rating: 4 },
      ],
    ],
    [
      'blank words',
      (v: Survey) => [
        { questionId: rated(v), rating: 3 },
        { questionId: written(v), text: '   ' },
      ],
    ],
    [
      'words over 2000 characters',
      (v: Survey) => [
        { questionId: rated(v), rating: 3 },
        { questionId: written(v), text: 'x'.repeat(2001) },
      ],
    ],
    ['an unknown field', (v: Survey) => [{ questionId: rated(v), rating: 3, name: 'Ana' }]],
  ])('refuses %s', async (_name, answers) => {
    const s = await team();
    const survey = await opened(s);
    expect((await answer(s, s.ana, survey.id, answers(survey))).statusCode).toBe(400);
  });

  test('only someone asked: a manager not asked is told so, a member not asked finds nothing', async () => {
    const s = await team();
    const survey = await opened(s, surveyBody({ audience: 'chosen', userIds: [s.ana.id] }));
    const one = [{ questionId: rated(survey), rating: 3 }];
    const owner = await answer(s, s.owner, survey.id, one);
    expect(owner.statusCode).toBe(403);
    expect(owner.json().error).toBe('not_asked');
    expect((await answer(s, s.ben, survey.id, one)).statusCode).toBe(404);
    expect((await answer(s, s.guest, survey.id, one)).statusCode).toBe(403);
    expect((await answer(s, s.ana, survey.id, one)).statusCode).toBe(200);
  });

  test('a member who has left may not answer', async () => {
    const s = await team();
    const survey = await opened(s);
    await request(`${s.ws}/members/${s.dee.id}`, { method: 'DELETE', actor: s.owner });
    const sent = await answer(s, s.dee, survey.id, [{ questionId: rated(survey), rating: 3 }]);
    expect(sent.statusCode).toBe(404);
  });

  test('closed by hand, or past its closing day, nobody more may answer', async () => {
    const s = await team();
    const shut = await opened(s);
    expect((await act(s, s.admin, shut.id, 'close')).statusCode).toBe(200);
    const late = await answer(s, s.ana, shut.id, [{ questionId: rated(shut), rating: 3 }]);
    expect(late.statusCode).toBe(409);
    expect(late.json().error).toBe('closed');
    const lapsed = await opened(s);
    await closingPassed(lapsed.id);
    const after = await answer(s, s.ana, lapsed.id, [{ questionId: rated(lapsed), rating: 3 }]);
    expect(after.statusCode).toBe(409);
    expect(after.json().error).toBe('closed');
  });
});

describe('kept apart from names', () => {
  test('survey_answers has no column that could name or time a person', async () => {
    const { ownerDb } = await getHarness();
    const columns = (await ownerDb.execute(sql`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'survey_answers'
      order by column_name`)) as unknown as { column_name: string }[];
    expect(columns.map((c) => c.column_name)).toEqual([
      'id',
      'kind',
      'question_id',
      'rating',
      'survey_id',
      'text',
      // The workspace names no person; it holds the row to its survey's.
      'workspace_id',
    ]);
    const references = (await ownerDb.execute(sql`
      select distinct ccu.table_name as target
      from information_schema.table_constraints tc
      join information_schema.constraint_column_usage ccu
        on ccu.constraint_name = tc.constraint_name and ccu.table_schema = tc.table_schema
      where tc.table_schema = 'public' and tc.table_name = 'survey_answers'
        and tc.constraint_type = 'FOREIGN KEY'
      order by 1`)) as unknown as { target: string }[];
    expect(references.map((r) => r.target)).toEqual(['survey_questions', 'surveys', 'workspaces']);
  });

  test('the rows written hold the answers and nothing of who sent them', async () => {
    const s = await team();
    const survey = await opened(s);
    await answered(s, s.ana, survey, 5, 'Ana wrote this');
    const { ownerDb } = await getHarness();
    const rows = await ownerDb
      .select()
      .from(surveyAnswers)
      .where(eq(surveyAnswers.surveyId, survey.id));
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toContain(s.ana.id);
    expect(rows.map((row) => row.rating ?? row.text).sort()).toEqual([5, 'Ana wrote this'].sort());
  });

  test('a rating can only answer a rating question, even written straight to the table', async () => {
    const s = await team();
    const survey = await opened(s);
    const { ownerDb } = await getHarness();
    const wrongKind = await refusal(
      ownerDb.insert(surveyAnswers).values({
        surveyId: survey.id,
        workspaceId: s.workspaceId,
        questionId: written(survey),
        kind: 'rating',
        rating: 3,
      }),
    );
    expect(wrongKind).toContain('survey_answers_question_kind_fk');
    const twoAtOnce = await refusal(
      ownerDb.insert(surveyAnswers).values({
        surveyId: survey.id,
        workspaceId: s.workspaceId,
        questionId: rated(survey),
        kind: 'rating',
        rating: 3,
        text: 'x',
      }),
    );
    expect(twoAtOnce).toContain('survey_answers_matches_kind');
  });

  test('an answer, a question or a place held to another workspace is refused', async () => {
    const s = await team();
    const survey = await opened(s);
    const { ownerDb } = await getHarness();
    const elsewhere = s.elsewhere.replace('/workspaces/', '');
    const answer = await refusal(
      ownerDb.insert(surveyAnswers).values({
        surveyId: survey.id,
        workspaceId: elsewhere,
        questionId: rated(survey),
        kind: 'rating',
        rating: 3,
      }),
    );
    expect(answer).toContain('_ws_fk');
    const question = await refusal(
      ownerDb.insert(surveyQuestions).values({
        surveyId: survey.id,
        workspaceId: elsewhere,
        position: 5,
        kind: 'text',
        prompt: 'x',
      }),
    );
    expect(question).toContain('survey_questions_survey_id_ws_fk');
    const place = await refusal(
      ownerDb
        .insert(surveyPeople)
        .values({ surveyId: survey.id, workspaceId: elsewhere, userId: s.stranger.id }),
    );
    expect(place).toContain('survey_people_survey_id_ws_fk');
  });
});

describe('results', () => {
  test('wait for the close, even for managers, who see only how many have answered', async () => {
    const s = await team();
    const survey = await opened(s);
    for (const who of [s.ana, s.ben, s.cy]) await answered(s, who, survey, 4);
    const open = await read(s, s.owner, survey.id);
    expect(open.results).toBeNull();
    expect(open.progress?.answered).toBe(3);
    await act(s, s.owner, survey.id, 'close');
    expect((await read(s, s.owner, survey.id)).results?.answered).toBe(3);
  });

  test('say only how many answered until three have, then the totals and the average', async () => {
    const s = await team();
    const few = await opened(s);
    await answered(s, s.ana, few, 5);
    await answered(s, s.ben, few, 4);
    await act(s, s.owner, few.id, 'close');
    expect((await read(s, s.owner, few.id)).results).toEqual({ answered: 2, questions: null });
    const survey = await opened(s);
    await answered(s, s.ana, survey, 5);
    await answered(s, s.ben, survey, 4);
    await answered(s, s.cy, survey, 2);
    await act(s, s.owner, survey.id, 'close');
    const results = (await read(s, s.owner, survey.id)).results;
    expect(results?.answered).toBe(3);
    expect(results?.questions?.[0]).toEqual({
      questionId: rated(survey),
      kind: 'rating',
      answers: 3,
      shown: true,
      totals: { counts: [0, 1, 0, 1, 1], answers: 3, average: 3.7 },
    });
  });

  test('written answers show from three, in no set order and without names', async () => {
    const s = await team();
    const few = await opened(s);
    await answered(s, s.ana, few, 3, 'More strategy');
    await answered(s, s.ben, few, 3, 'Shorter papers');
    await answered(s, s.cy, few, 3);
    await act(s, s.owner, few.id, 'close');
    const early = (await read(s, s.owner, few.id)).results?.questions?.[1];
    expect(early).toEqual({ questionId: written(few), kind: 'text', answers: 2, shown: false });
    const survey = await opened(s);
    await answered(s, s.ana, survey, 3, 'More strategy');
    await answered(s, s.ben, survey, 3, 'Shorter papers');
    await answered(s, s.dee, survey, 3, 'Fewer reports');
    await act(s, s.owner, survey.id, 'close');
    const late = (await read(s, s.owner, survey.id)).results?.questions?.[1];
    expect(late?.shown).toBe(true);
    expect(new Set(late?.texts)).toEqual(
      new Set(['More strategy', 'Shorter papers', 'Fewer reports']),
    );
    expect(JSON.stringify(late)).not.toMatch(/Ana|Ben|Dee/);
  });

  test('the people asked read them once it closes; never before, never anyone not asked', async () => {
    const s = await team();
    const survey = await opened(
      s,
      surveyBody({ audience: 'chosen', userIds: [s.ana.id, s.ben.id, s.cy.id] }),
    );
    for (const [who, rating] of [
      [s.ana, 5],
      [s.ben, 4],
      [s.cy, 4],
    ] as const) {
      await answered(s, who, survey, rating);
    }
    expect((await read(s, s.ana, survey.id)).results).toBeNull();
    expect((await read(s, s.ana, survey.id)).waiting).toBeNull();
    expect((await read(s, s.admin, survey.id)).results).toBeNull();
    expect((await read(s, s.admin, survey.id)).progress?.answered).toBe(3);
    await act(s, s.owner, survey.id, 'close');
    const closed = await read(s, s.ana, survey.id);
    expect(closed.state).toBe('closed');
    expect(closed.results?.questions?.[0]?.shown).toBe(true);
    expect(closed.progress).toBeNull();
    expect((await request(`${s.ws}/surveys/${survey.id}`, { actor: s.dee })).statusCode).toBe(404);
  });
});

describe('closing', () => {
  test('by hand: once, in the trail with how many answered', async () => {
    const s = await team();
    const survey = await opened(s);
    await answered(s, s.ana, survey, 4);
    const shut = await act(s, s.admin, survey.id, 'close');
    expect(shut.statusCode).toBe(200);
    expect(shut.json().survey.state).toBe('closed');
    expect(shut.json().survey.waiting).toBeNull();
    const again = await act(s, s.admin, survey.id, 'close');
    expect(again.statusCode).toBe(409);
    const { ownerDb } = await getHarness();
    const [closed] = await ownerDb
      .select({ payload: auditEvents.payload, actorId: auditEvents.actorId })
      .from(auditEvents)
      .where(and(eq(auditEvents.entityId, survey.id), eq(auditEvents.eventType, 'survey.closed')));
    expect(closed?.actorId).toBe(s.admin.id);
    expect(JSON.parse(String(closed?.payload))).toMatchObject({ answered: 1, total: 6 });
  });

  test('on its own the day after its closing day, when next read', async () => {
    const s = await team();
    const survey = await opened(s);
    await closingPassed(survey.id);
    const listed = (await request(`${s.ws}/surveys`, { actor: s.ana })).json().surveys as Survey[];
    expect(listed[0]).toMatchObject({ id: survey.id, state: 'closed' });
    expect(listed[0]?.closedAt).toBe(`${seatToday()}T00:00:00.000Z`);
    const { ownerDb } = await getHarness();
    const trail = await ownerDb
      .select({ actorId: auditEvents.actorId, payload: auditEvents.payload })
      .from(auditEvents)
      .where(and(eq(auditEvents.entityId, survey.id), eq(auditEvents.eventType, 'survey.closed')));
    expect(trail).toHaveLength(1);
    expect(trail[0]?.actorId).toBeNull();
    expect(JSON.parse(String(trail[0]?.payload))).toMatchObject({ automatic: true });
    // Read again, it is closed already: nothing more in the trail.
    await read(s, s.owner, survey.id);
    const [{ n } = { n: 0 }] = await ownerDb
      .select({ n: sql<number>`count(*)::int` })
      .from(surveys)
      .where(eq(surveys.state, 'closed'));
    expect(n).toBe(1);
  });
});

describe('reminding', () => {
  test('tells only those who have not answered, the reminder aside, once a day', async () => {
    const s = await team();
    const survey = await opened(s);
    await answered(s, s.ana, survey, 4);
    const sent = await act(s, s.admin, survey.id, 'remind');
    expect(sent.statusCode).toBe(200);
    expect(sent.json().survey.lastRemindedAt).not.toBeNull();
    const changes = async (userId: string) => (await noticesOf(userId)).map((n) => n.change);
    expect(await changes(s.ben.id)).toEqual(['survey_open', 'survey_reminder']);
    expect(await changes(s.ana.id)).toEqual(['survey_open']);
    // The admin who reminded is not reminded; the owner who opened it was never told it opened.
    expect(await changes(s.admin.id)).toEqual(['survey_open']);
    expect(await changes(s.owner.id)).toEqual(['survey_reminder']);
    const again = await act(s, s.admin, survey.id, 'remind');
    expect(again.statusCode).toBe(409);
    expect(again.json().error).toBe('reminded_recently');
    const { ownerDb } = await getHarness();
    await ownerDb
      .update(surveys)
      .set({ lastRemindedAt: new Date(Date.now() - 25 * 3_600_000) })
      .where(eq(surveys.id, survey.id));
    expect((await act(s, s.owner, survey.id, 'remind')).statusCode).toBe(200);
    expect(await changes(s.ben.id)).toEqual(['survey_open', 'survey_reminder', 'survey_reminder']);
  });

  test('is refused once everyone has answered, or once it has closed', async () => {
    const s = await team();
    const survey = await opened(s, surveyBody({ audience: 'chosen', userIds: [s.ana.id] }));
    await answered(s, s.ana, survey, 4);
    const nobody = await act(s, s.owner, survey.id, 'remind');
    expect(nobody.statusCode).toBe(409);
    expect(nobody.json().error).toBe('nobody_waiting');
    const other = await opened(s);
    await act(s, s.owner, other.id, 'close');
    const closed = await act(s, s.owner, other.id, 'remind');
    expect(closed.statusCode).toBe(409);
    expect(closed.json().error).toBe('closed');
  });
});
