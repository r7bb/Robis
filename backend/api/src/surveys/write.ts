import {
  type AuditActor,
  holdLock,
  memberNow,
  notify,
  recordAudit,
  surveyAnswers,
  surveyPeople,
  surveyQuestions,
  surveys,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  checkSurveyAnswers,
  type NotificationChange,
  type SentAnswer,
  SURVEY_REMIND_GAP_MS,
  SURVEYS_OPEN_MAX,
  type SurveyAudience,
  type SurveyQuestionKind,
  shuffled,
  surveyPastClosing,
} from '@robis/shared';
import { and, count, eq, gte, inArray, isNull, lt, ne, or, type SQL, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { votingSeats } from '../motions/store.ts';
import { countedPeople, questionsOf, type SurveyRow, surveyIn, waiting } from './store.ts';

/**
 * Changes to surveys, each inside the caller's transaction with the survey
 * held, so answers, reminders and closing take turns. Opening, reminding
 * and closing are in the trail; answering is not, on purpose: an entry
 * saying who answered, and exactly when, is one more thing that could tie
 * a person to their answers. The survey records only the day.
 */

type Actor = AuditActor & { id: string };

export type NewSurvey = {
  title: string;
  intro?: string | null;
  audience: SurveyAudience;
  userIds: readonly string[];
  closesOn: string;
  questions: readonly { kind: SurveyQuestionKind; prompt: string; required: boolean }[];
};

/** Of the workspace's members today (never a guest or an agent), those `narrowed` keeps. */
async function membersToday(tx: Tx, workspaceId: string, narrowed?: SQL) {
  const rows = await tx
    .select({ userId: workspaceMembers.userId })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        memberNow(),
        ne(workspaceMembers.role, 'GUEST'),
        ne(users.kind, 'agent'),
        narrowed,
      ),
    );
  return rows.map((row) => row.userId);
}

/** Who a new survey asks, fixed now. */
async function peopleAsked(tx: Tx, workspaceId: string, input: NewSurvey, today: string) {
  if (input.audience === 'everyone') return membersToday(tx, workspaceId);
  if (input.audience === 'voting_seats') {
    const seats = await votingSeats(tx, workspaceId, today);
    const holders = [...new Set(seats.flatMap((seat) => (seat.userId ? [seat.userId] : [])))];
    if (holders.length === 0) return [];
    return membersToday(tx, workspaceId, inArray(workspaceMembers.userId, holders));
  }
  const found = await membersToday(
    tx,
    workspaceId,
    inArray(workspaceMembers.userId, [...input.userIds]),
  );
  if (found.length !== input.userIds.length) {
    throw ApiError.badRequest(
      'Ask only members of this workspace, never guests or agents',
      'person_not_found',
    );
  }
  return found;
}

/** Tell these people, the actor aside, that a survey waits for their answers. */
async function tellPeople(
  tx: Tx,
  actor: Actor,
  survey: SurveyRow,
  people: readonly string[],
  change: NotificationChange,
  key: string,
) {
  await notify(
    tx,
    people
      .filter((userId) => userId !== actor.id)
      .map((userId) => ({
        userId,
        workspaceId: survey.workspaceId,
        actorId: actor.id,
        kind: 'survey',
        entityType: 'survey',
        entityId: survey.id,
        dedupeKey: `survey:${survey.id}:${key}`,
        payload: { surveyId: survey.id, title: survey.title, change, closesOn: survey.closesOn },
      })),
  );
}

/** One survey opens at a time in a workspace, so two at once cannot both pass the cap. */
const openingLock = (workspaceId: string) => `surveys:${workspaceId}`;

/** A 409 when the workspace already has as many surveys open as it may. */
async function checkRoomToOpen(tx: Tx, workspaceId: string, today: string) {
  await holdLock(tx, openingLock(workspaceId));
  const [open] = await tx
    .select({ n: count() })
    .from(surveys)
    .where(
      and(
        eq(surveys.workspaceId, workspaceId),
        eq(surveys.state, 'open'),
        gte(surveys.closesOn, today),
      ),
    );
  if ((open?.n ?? 0) >= SURVEYS_OPEN_MAX) {
    throw ApiError.conflict(
      `Close a survey first: a workspace keeps at most ${SURVEYS_OPEN_MAX} open at once`,
      'too_many_open',
    );
  }
}

/** Open a survey asking its audience, fixed now, and tell them. Returns its id. */
export async function createSurvey(
  tx: Tx,
  actor: Actor,
  at: { workspaceId: string; input: NewSurvey; today: string },
): Promise<string> {
  const { workspaceId, input, today } = at;
  if (input.closesOn < today) {
    throw ApiError.badRequest('Pick today or a later day to close it', 'closing_day');
  }
  await checkRoomToOpen(tx, workspaceId, today);
  const people = await peopleAsked(tx, workspaceId, input, today);
  if (people.length === 0) {
    throw ApiError.conflict('Nobody in this workspace is left to ask', 'nobody_to_ask');
  }
  const [row] = await tx
    .insert(surveys)
    .values({
      workspaceId,
      title: input.title,
      intro: input.intro ?? null,
      audience: input.audience,
      closesOn: input.closesOn,
      createdBy: actor.id,
    })
    .returning();
  if (!row) throw new Error('surveys insert returned nothing');
  await tx.insert(surveyQuestions).values(
    input.questions.map((question, position) => ({
      surveyId: row.id,
      workspaceId,
      position,
      ...question,
    })),
  );
  await tx
    .insert(surveyPeople)
    .values(people.map((userId) => ({ surveyId: row.id, workspaceId, userId })));
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'survey',
    entityId: row.id,
    eventType: 'survey.created',
    payload: {
      title: row.title,
      audience: row.audience,
      people: people.length,
      questions: input.questions.length,
      closesOn: row.closesOn,
    },
  });
  const change = 'survey_open' satisfies NotificationChange;
  await tellPeople(tx, actor, row, people, change, 'open');
  return row.id;
}

/** The survey held, open and not past its closing day, or a 409. */
async function heldOpen(tx: Tx, workspaceId: string, surveyId: string, today: string) {
  const row = await surveyIn(tx, workspaceId, surveyId, { lock: true });
  if (row.state !== 'open' || surveyPastClosing(row.closesOn, today)) {
    throw ApiError.conflict('This survey is closed', 'closed');
  }
  return row;
}

/** The actor's row in the survey while they are still counted, or a 403. */
async function askedPlace(tx: Tx, survey: SurveyRow, userId: string) {
  const people = await countedPeople(tx, survey);
  const place = people.find((person) => person.userId === userId);
  if (!place) throw new ApiError(403, 'not_asked', 'You are not asked to answer this survey');
  return place;
}

/**
 * Send a person's answers, once. In one transaction: their row is marked
 * answered (the day only), the survey's count goes up by one, and their
 * answers are written in one statement in a random order, with nothing in
 * them that names or times them.
 */
export async function answerSurvey(
  tx: Tx,
  actor: Actor,
  at: { workspaceId: string; surveyId: string; answers: readonly SentAnswer[]; today: string },
) {
  const survey = await heldOpen(tx, at.workspaceId, at.surveyId, at.today);
  const place = await askedPlace(tx, survey, actor.id);
  if (place.answeredOn !== null) {
    throw ApiError.conflict('You have already answered this survey', 'already_answered');
  }
  const checked = checkSurveyAnswers(await questionsOf(tx, survey.id), at.answers);
  if (!checked.ok) throw ApiError.badRequest(checked.message, 'bad_answers');
  const marked = await tx
    .update(surveyPeople)
    .set({ answeredOn: at.today })
    .where(
      and(
        eq(surveyPeople.surveyId, survey.id),
        eq(surveyPeople.userId, actor.id),
        isNull(surveyPeople.answeredOn),
      ),
    )
    .returning({ userId: surveyPeople.userId });
  if (marked.length === 0) {
    throw ApiError.conflict('You have already answered this survey', 'already_answered');
  }
  if (checked.rows.length > 0) {
    await tx.insert(surveyAnswers).values(
      shuffled(checked.rows).map((row) => ({
        surveyId: survey.id,
        workspaceId: survey.workspaceId,
        ...row,
      })),
    );
  }
  await tx
    .update(surveys)
    .set({ answered: sql`${surveys.answered} + 1` })
    .where(eq(surveys.id, survey.id));
}

/** Remind everyone still counted who has not answered: at most once a day. */
export async function remindSurvey(
  tx: Tx,
  actor: Actor,
  at: { workspaceId: string; surveyId: string; today: string; now: Date },
) {
  const survey = await heldOpen(tx, at.workspaceId, at.surveyId, at.today);
  const people = waiting(await countedPeople(tx, survey));
  if (people.length === 0) {
    throw ApiError.conflict('Everyone asked has answered', 'nobody_waiting');
  }
  const since = new Date(at.now.getTime() - SURVEY_REMIND_GAP_MS);
  const marked = await tx
    .update(surveys)
    .set({ lastRemindedAt: at.now })
    .where(
      and(
        eq(surveys.id, survey.id),
        or(isNull(surveys.lastRemindedAt), lt(surveys.lastRemindedAt, since)),
      ),
    )
    .returning({ id: surveys.id });
  if (marked.length === 0) {
    throw ApiError.conflict('A reminder went less than a day ago', 'reminded_recently');
  }
  await recordAudit(tx, actor, {
    workspaceId: at.workspaceId,
    entityType: 'survey',
    entityId: survey.id,
    eventType: 'survey.reminded',
    payload: { title: survey.title, people: people.length },
  });
  const ids = people.map((person) => person.userId);
  const change = 'survey_reminder' satisfies NotificationChange;
  await tellPeople(tx, actor, survey, ids, change, `reminder:${at.now.toISOString()}`);
}

/** Close the survey before its day: nobody more answers, and the people asked read the results. */
export async function closeSurvey(
  tx: Tx,
  actor: Actor,
  at: { workspaceId: string; surveyId: string; today: string },
) {
  const survey = await heldOpen(tx, at.workspaceId, at.surveyId, at.today);
  const people = await countedPeople(tx, survey);
  await tx
    .update(surveys)
    .set({ state: 'closed', closedAt: new Date() })
    .where(and(eq(surveys.id, survey.id), eq(surveys.state, 'open')));
  await recordAudit(tx, actor, {
    workspaceId: at.workspaceId,
    entityType: 'survey',
    entityId: survey.id,
    eventType: 'survey.closed',
    payload: {
      title: survey.title,
      answered: people.length - waiting(people).length,
      total: people.length,
    },
  });
}
