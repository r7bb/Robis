import {
  type AuditActor,
  type Database,
  type Executor,
  memberNow,
  recordAudit,
  surveyAnswers,
  surveyPeople,
  surveyQuestions,
  surveys,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  isUuid,
  mayReadResults,
  SURVEYS_LISTED,
  type SurveyResults,
  surveyClosedAt,
  surveyProgress,
  surveyResults,
  surveyResultsShown,
} from '@robis/shared';
import { and, asc, count, desc, eq, inArray, lt, ne, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/**
 * Reading surveys. A survey counts only the people asked who are in the
 * workspace today as members (`memberNow`, never a guest or an agent):
 * anyone else asked drops out of the count rather than standing as not
 * answered. Answers are read only as totals, and only once enough people
 * have answered (`surveyResults`). Every query is held to the workspace.
 */

export type SurveyRow = typeof surveys.$inferSelect;

/** Who is reading: their id, and whether they may manage surveys. */
export type Viewer = { id: string; manages: boolean };

/** Robis itself, for a survey that closes at the end of its closing day. */
const ROBIS: AuditActor = { id: null, kind: 'system' };

const notFound = () => ApiError.notFound('Survey not found');

/** This workspace's survey, or a 404; locked for update when asked. */
export async function surveyIn(
  db: Executor,
  workspaceId: string,
  surveyId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<SurveyRow> {
  if (!isUuid(surveyId)) throw notFound();
  const query = db
    .select()
    .from(surveys)
    .where(and(eq(surveys.id, surveyId), eq(surveys.workspaceId, workspaceId)));
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw notFound();
  return row;
}

/**
 * Close the workspace's surveys left open past their closing day, as of
 * the start of the day after it, each in the trail as Robis's own doing.
 * Read paths call it first: nothing reads a survey but through the API, so
 * no worker sweep is needed.
 */
export async function settleDue(db: Database, workspaceId: string, today: string) {
  await db.transaction(async (tx) => {
    const due = await tx
      .select({ id: surveys.id, title: surveys.title, closesOn: surveys.closesOn })
      .from(surveys)
      .where(
        and(
          eq(surveys.workspaceId, workspaceId),
          eq(surveys.state, 'open'),
          lt(surveys.closesOn, today),
        ),
      )
      .for('update', { skipLocked: true });
    for (const row of due) {
      await tx
        .update(surveys)
        .set({ state: 'closed', closedAt: surveyClosedAt(row.closesOn) })
        .where(and(eq(surveys.id, row.id), eq(surveys.state, 'open')));
      await recordAudit(tx, ROBIS, {
        workspaceId,
        entityType: 'survey',
        entityId: row.id,
        eventType: 'survey.closed',
        payload: { title: row.title, automatic: true },
      });
    }
  });
}

/** The people column, named in full, so a join never reads it as another table's. */
const counted = (workspaceId: string) =>
  and(
    eq(workspaceMembers.workspaceId, workspaceId),
    eq(workspaceMembers.userId, surveyPeople.userId),
    memberNow(),
    ne(workspaceMembers.role, 'GUEST'),
  );

/** The people a survey counts, by name: asked, and members of the workspace today. */
export async function countedPeople(db: Executor, survey: Pick<SurveyRow, 'id' | 'workspaceId'>) {
  return db
    .select({
      userId: surveyPeople.userId,
      name: users.name,
      answeredOn: surveyPeople.answeredOn,
    })
    .from(surveyPeople)
    .innerJoin(workspaceMembers, counted(survey.workspaceId))
    .innerJoin(users, and(eq(users.id, surveyPeople.userId), ne(users.kind, 'agent')))
    .where(eq(surveyPeople.surveyId, survey.id))
    .orderBy(asc(users.name), asc(users.username));
}

export type CountedPerson = Awaited<ReturnType<typeof countedPeople>>[number];

/** Of a survey's people, those still counted who have not answered. */
export const waiting = (people: readonly CountedPerson[]) =>
  people.filter((person) => person.answeredOn === null);

/** The viewer's own place: asked and still counted, and the day they answered. */
async function myPlace(db: Executor, survey: SurveyRow, viewerId: string) {
  const [row] = await db
    .select({ answeredOn: surveyPeople.answeredOn })
    .from(surveyPeople)
    .innerJoin(workspaceMembers, counted(survey.workspaceId))
    .where(and(eq(surveyPeople.surveyId, survey.id), eq(surveyPeople.userId, viewerId)));
  return { asked: row !== undefined, answeredOn: row?.answeredOn ?? null };
}

export function questionsOf(db: Executor, surveyId: string) {
  return db
    .select({
      id: surveyQuestions.id,
      position: surveyQuestions.position,
      kind: surveyQuestions.kind,
      prompt: surveyQuestions.prompt,
      required: surveyQuestions.required,
    })
    .from(surveyQuestions)
    .where(eq(surveyQuestions.surveyId, surveyId))
    .orderBy(asc(surveyQuestions.position));
}

type Question = Awaited<ReturnType<typeof questionsOf>>[number];

/**
 * The survey's results by the rules in `surveys.ts`. While too few have
 * answered, no answer is even read.
 */
async function resultsOf(
  db: Executor,
  survey: SurveyRow,
  questions: readonly Question[],
): Promise<SurveyResults> {
  if (!surveyResultsShown(survey.answered)) return surveyResults(questions, [], survey.answered);
  const answers = await db
    .select({
      questionId: surveyAnswers.questionId,
      rating: surveyAnswers.rating,
      text: surveyAnswers.text,
    })
    .from(surveyAnswers)
    .where(eq(surveyAnswers.surveyId, survey.id));
  return surveyResults(questions, answers, survey.answered);
}

async function creatorName(db: Executor, survey: SurveyRow): Promise<string | null> {
  if (!survey.createdBy) return null;
  const [row] = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, survey.createdBy));
  return row?.name ?? null;
}

/** The fields every survey shows, list or page. */
function summaryOf(
  survey: SurveyRow,
  extra: {
    questionCount: number;
    me: { asked: boolean; answeredOn: string | null };
    progress: { answered: number; total: number } | null;
  },
) {
  return {
    id: survey.id,
    title: survey.title,
    audience: survey.audience,
    state: survey.state,
    closesOn: survey.closesOn,
    createdAt: survey.createdAt,
    closedAt: survey.closedAt,
    ...extra,
  };
}

/** A 404 for someone neither asked nor managing: to them the survey is not here. */
export async function assertSees(db: Executor, survey: SurveyRow, viewer: Viewer) {
  if (viewer.manages) return;
  if (!(await myPlace(db, survey, viewer.id)).asked) throw notFound();
}

/** A survey's page as the viewer reads it, or a 404 for someone neither asked nor managing. */
export async function surveyView(db: Executor, survey: SurveyRow, viewer: Viewer) {
  const me = await myPlace(db, survey, viewer.id);
  if (!me.asked && !viewer.manages) throw notFound();
  const [questions, createdByName, people] = await Promise.all([
    questionsOf(db, survey.id),
    creatorName(db, survey),
    viewer.manages ? countedPeople(db, survey) : Promise.resolve(null),
  ]);
  const open = survey.state === 'open';
  const readsResults = mayReadResults({ ...viewer, asked: me.asked, state: survey.state });
  return {
    ...summaryOf(survey, {
      questionCount: questions.length,
      me,
      progress: people ? surveyProgress(people) : null,
    }),
    intro: survey.intro,
    createdByName,
    questions,
    canManage: viewer.manages,
    waiting:
      people && open
        ? waiting(people).map((person) => ({ userId: person.userId, name: person.name }))
        : null,
    lastRemindedAt: viewer.manages ? survey.lastRemindedAt : null,
    results: readsResults ? await resultsOf(db, survey, questions) : null,
  };
}

/** How many questions each of these surveys has. */
async function questionCounts(db: Executor, ids: readonly string[]) {
  if (ids.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ surveyId: surveyQuestions.surveyId, n: count() })
    .from(surveyQuestions)
    .where(inArray(surveyQuestions.surveyId, [...ids]))
    .groupBy(surveyQuestions.surveyId);
  return new Map(rows.map((row) => [row.surveyId, row.n]));
}

/** For each survey, the people counted, as a manager's list shows how many answered. */
async function progressOf(db: Executor, workspaceId: string, ids: readonly string[]) {
  if (ids.length === 0) return new Map<string, { answered: number; total: number }>();
  const rows = await db
    .select({
      surveyId: surveyPeople.surveyId,
      total: count(),
      answered: sql<number>`count(${surveyPeople.answeredOn})::int`,
    })
    .from(surveyPeople)
    .innerJoin(workspaceMembers, counted(workspaceId))
    .innerJoin(users, and(eq(users.id, surveyPeople.userId), ne(users.kind, 'agent')))
    .where(inArray(surveyPeople.surveyId, [...ids]))
    .groupBy(surveyPeople.surveyId);
  return new Map(rows.map((row) => [row.surveyId, { answered: row.answered, total: row.total }]));
}

/** The viewer's own place in each of these surveys. */
async function placesOf(db: Executor, workspaceId: string, viewerId: string, ids: string[]) {
  if (ids.length === 0) return new Map<string, string | null>();
  const rows = await db
    .select({ surveyId: surveyPeople.surveyId, answeredOn: surveyPeople.answeredOn })
    .from(surveyPeople)
    .innerJoin(workspaceMembers, counted(workspaceId))
    .where(and(eq(surveyPeople.userId, viewerId), inArray(surveyPeople.surveyId, ids)));
  return new Map(rows.map((row) => [row.surveyId, row.answeredOn]));
}

/** The surveys the viewer may see: every one for a manager, else those they are asked. */
function listedRows(db: Executor, workspaceId: string, viewer: Viewer) {
  const query = db.select({ survey: surveys }).from(surveys);
  const order = [
    sql`${surveys.state} = 'open' desc`,
    sql`case when ${surveys.state} = 'open' then ${surveys.closesOn} end asc`,
    desc(surveys.closedAt),
    desc(surveys.createdAt),
  ];
  const mine = viewer.manages
    ? query
    : query.innerJoin(
        surveyPeople,
        and(eq(surveyPeople.surveyId, surveys.id), eq(surveyPeople.userId, viewer.id)),
      );
  return mine
    .where(eq(surveys.workspaceId, workspaceId))
    .orderBy(...order)
    .limit(SURVEYS_LISTED);
}

/** A workspace's surveys as the viewer may see them, open ones first. */
export async function listSurveys(db: Executor, workspaceId: string, viewer: Viewer) {
  const rows = (await listedRows(db, workspaceId, viewer)).map((row) => row.survey);
  const ids = rows.map((row) => row.id);
  const [counts, progress, places] = await Promise.all([
    questionCounts(db, ids),
    viewer.manages ? progressOf(db, workspaceId, ids) : Promise.resolve(null),
    placesOf(db, workspaceId, viewer.id, ids),
  ]);
  return rows.map((row) =>
    summaryOf(row, {
      questionCount: counts.get(row.id) ?? 0,
      me: { asked: places.has(row.id), answeredOn: places.get(row.id) ?? null },
      progress: progress ? (progress.get(row.id) ?? { answered: 0, total: 0 }) : null,
    }),
  );
}
