import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { runApiJobs } from '@robis/api/automation-runner';
import { runExportJob } from '@robis/api/export-job';
import { surveyAnswers, surveyPeople, surveys, WORKSPACE_EXPORT_JOB } from '@robis/database';
import { SURVEY_COPY_NOTE, seatToday } from '@robis/shared';
import { localDiskStorage, readZip } from '@robis/storage';
import { eq } from 'drizzle-orm';
import {
  ACTOR_PASSWORD,
  type Actor,
  closeHarness,
  getHarness,
  MEDIA_ROOT,
  request,
  resetDatabase,
} from './harness.ts';
import {
  act,
  answered,
  closingPassed,
  opened,
  read,
  surveyBody,
  type Team,
  team,
} from './surveys-fixture.ts';

/**
 * Surveys as people come and go: Your day lists what waits for you; the
 * inbox says who asked; an account that goes takes its places with it and
 * leaves its answers, which never named it; a workspace export holds the
 * totals and never who said what; a person's own copy lists the surveys
 * they were asked, and says why their answers are not in it.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const mine = async (actor: Actor) => {
  const got = await request('/me/surveys', { actor });
  expect(got.statusCode).toBe(200);
  return got.json().surveys as { surveyId: string; title: string; closesOn: string }[];
};

describe('Your day', () => {
  test('lists the surveys waiting for you, soonest closing first, until answered or closed', async () => {
    const s = await team();
    const later = await opened(s, surveyBody({ title: 'Annual survey', closesOn: '2099-03-01' }));
    const sooner = await opened(
      s,
      surveyBody({ title: 'Self-evaluation', closesOn: '2099-02-01' }),
    );
    const shut = await opened(s, surveyBody({ title: 'Closed early' }));
    const lapsed = await opened(s, surveyBody({ title: 'Ran out' }));
    // The two closing on 31 January first, the older first; then February, then March.
    expect((await mine(s.ben)).map((x) => x.title)).toEqual([
      'Closed early',
      'Ran out',
      'Self-evaluation',
      'Annual survey',
    ]);
    await answered(s, s.ben, sooner, 4);
    await act(s, s.owner, shut.id, 'close');
    await closingPassed(lapsed.id);
    expect(await mine(s.ben)).toEqual([
      expect.objectContaining({ surveyId: later.id, closesOn: '2099-03-01' }),
    ]);
    expect(await mine(s.guest)).toEqual([]);
  });

  test('drops a survey from someone who has left its workspace', async () => {
    const s = await team();
    await opened(s);
    await request(`${s.ws}/members/${s.dee.id}`, { method: 'DELETE', actor: s.owner });
    expect(await mine(s.dee)).toEqual([]);
  });
});

describe('the inbox', () => {
  test('says who asked, and leads to the survey', async () => {
    const s = await team();
    const survey = await opened(s);
    const inbox = await request('/notifications', { actor: s.ana });
    expect(inbox.statusCode).toBe(200);
    const notice = inbox.json().notifications.find((n: { kind: string }) => n.kind === 'survey');
    expect(notice).toMatchObject({
      kind: 'survey',
      payload: { surveyId: survey.id, title: 'Board self-evaluation', change: 'survey_open' },
    });
  });
});

/** Ana, Ben and Cy answer; Ana writes some words. */
async function threeAnswers(s: Team) {
  const survey = await opened(s);
  await answered(s, s.ana, survey, 5, 'Ana says more strategy');
  await answered(s, s.ben, survey, 3);
  await answered(s, s.cy, survey, 4);
  return survey;
}

describe('deleting an account', () => {
  test('takes its places in surveys, leaves its answers, and unsigns what it opened', async () => {
    const s = await team();
    const survey = await opened(s, surveyBody(), s.admin);
    await answered(s, s.ana, survey, 5, 'Kept without a name');
    await answered(s, s.ben, survey, 3);
    await answered(s, s.cy, survey, 4);
    for (const who of [s.ana, s.admin]) {
      const gone = await request('/auth/me', {
        method: 'DELETE',
        actor: who,
        payload: { password: ACTOR_PASSWORD, workspaces: [] },
      });
      expect(gone.statusCode).toBe(204);
    }
    const { ownerDb } = await getHarness();
    const places = await ownerDb
      .select()
      .from(surveyPeople)
      .where(eq(surveyPeople.userId, s.ana.id));
    expect(places).toEqual([]);
    const [row] = await ownerDb.select().from(surveys).where(eq(surveys.id, survey.id));
    expect(row?.createdBy).toBeNull();
    expect(row?.answered).toBe(3);
    const answers = await ownerDb
      .select()
      .from(surveyAnswers)
      .where(eq(surveyAnswers.surveyId, survey.id));
    expect(answers).toHaveLength(4);
    const now = await read(s, s.owner, survey.id);
    expect(now.createdByName).toBeNull();
    expect(now.results).toBeNull();
    expect(now.progress).toEqual({ answered: 2, total: 4 });
  });
});

describe('a workspace export', () => {
  test('holds each survey’s questions and totals, how many it asked, and nobody’s answers', async () => {
    const s = await team();
    const survey = await threeAnswers(s);
    await act(s, s.owner, survey.id, 'close');
    const few = await opened(s, surveyBody({ title: 'Too few' }));
    await answered(s, s.ana, few, 1);
    await act(s, s.owner, few.id, 'close');
    const still = await threeAnswers(s);
    const base = `${s.ws}/exports`;
    const asked = await request(base, { method: 'POST', actor: s.owner });
    expect(asked.statusCode).toBe(202);
    const { db } = await getHarness();
    await runApiJobs(
      db,
      'test-runner',
      { error() {} },
      {
        [WORKSPACE_EXPORT_JOB]: (payload) =>
          runExportJob(db, localDiskStorage(MEDIA_ROOT), payload),
      },
    );
    const exportId = asked.json().export.id as string;
    const url = (
      await request(`${base}/${exportId}/link`, { method: 'POST', actor: s.owner })
    ).json().url as string;
    const got = await request(url.replace(/^\/api/, ''), { actor: s.owner });
    const entries = readZip(new Uint8Array(got.rawPayload), 10_000_000);
    const text = new Map(entries.map((e) => [e.name, new TextDecoder().decode(e.data)]));
    const rows = (text.get('surveys.jsonl') ?? '')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    const full = rows.find((row) => row.id === survey.id);
    expect(full).toMatchObject({ title: 'Board self-evaluation', asked: 6, answered: 3 });
    expect(full.questions[0].result.totals).toEqual({
      counts: [0, 0, 1, 1, 1],
      answers: 3,
      average: 4,
    });
    expect(full.questions[1].result).toMatchObject({ shown: false, answers: 1 });
    const thin = rows.find((row) => row.id === few.id);
    expect(thin.questions.map((q: { result: unknown }) => q.result)).toEqual([null, null]);
    const open = rows.find((row) => row.id === still.id);
    expect(open.questions.map((q: { result: unknown }) => q.result)).toEqual([null, null]);
    const all = [...text.values()].join('\n');
    expect(all).not.toContain('survey_people');
    expect(text.has('survey-answers.jsonl')).toBe(false);
    expect(JSON.stringify(rows)).not.toContain(s.ana.id);
    expect(JSON.stringify(rows)).not.toContain('Ana says');
    expect(text.get('README.txt')).toContain('surveys.jsonl');
  });
});

describe('your own account copy', () => {
  test('lists the surveys you were asked and the day you answered, never what you said', async () => {
    const s = await team();
    await threeAnswers(s);
    await opened(s, surveyBody({ title: 'Not yet answered' }));
    const copy = await request('/me/export', {
      method: 'POST',
      actor: s.ana,
      payload: { password: ACTOR_PASSWORD },
    });
    expect(copy.statusCode).toBe(200);
    const asked = copy.json().surveysAsked;
    expect(asked.note).toBe(SURVEY_COPY_NOTE);
    expect(asked.surveys).toEqual([
      {
        workspace: 'Harbour Trust',
        title: 'Board self-evaluation',
        closesOn: '2099-01-31',
        state: 'open',
        answeredOn: seatToday(),
      },
      {
        workspace: 'Harbour Trust',
        title: 'Not yet answered',
        closesOn: '2099-01-31',
        state: 'open',
        answeredOn: null,
      },
    ]);
    expect(JSON.stringify(copy.json())).not.toContain('Ana says more strategy');
  });
});
