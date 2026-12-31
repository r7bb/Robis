import {
  type Executor,
  surveyAnswers,
  surveyPeople,
  surveyQuestions,
  surveys,
} from '@robis/database';
import { surveyResults } from '@robis/shared';
import { asc, count, eq } from 'drizzle-orm';

/**
 * Surveys in a workspace export: each survey with its questions and, once
 * it has closed, its results as owners and admins read them in the app,
 * totals only and nothing but how many answered until three have; and how
 * many people it asked. Who was asked, who answered and any one person's answers stay
 * out, as the time polls' do: the answers were never kept with a name.
 */
export async function surveyRows(db: Executor, workspaceId: string) {
  const [rows, questions, answers, asked] = await Promise.all([
    db
      .select()
      .from(surveys)
      .where(eq(surveys.workspaceId, workspaceId))
      .orderBy(asc(surveys.createdAt), asc(surveys.id)),
    db
      .select({
        id: surveyQuestions.id,
        surveyId: surveyQuestions.surveyId,
        position: surveyQuestions.position,
        kind: surveyQuestions.kind,
        prompt: surveyQuestions.prompt,
        required: surveyQuestions.required,
      })
      .from(surveyQuestions)
      .innerJoin(surveys, eq(surveys.id, surveyQuestions.surveyId))
      .where(eq(surveys.workspaceId, workspaceId))
      .orderBy(asc(surveyQuestions.position)),
    db
      .select({
        surveyId: surveyAnswers.surveyId,
        questionId: surveyAnswers.questionId,
        rating: surveyAnswers.rating,
        text: surveyAnswers.text,
      })
      .from(surveyAnswers)
      .innerJoin(surveys, eq(surveys.id, surveyAnswers.surveyId))
      .where(eq(surveys.workspaceId, workspaceId)),
    db
      .select({ surveyId: surveyPeople.surveyId, n: count() })
      .from(surveyPeople)
      .innerJoin(surveys, eq(surveys.id, surveyPeople.surveyId))
      .where(eq(surveys.workspaceId, workspaceId))
      .groupBy(surveyPeople.surveyId),
  ]);
  const askedOf = new Map(asked.map((row) => [row.surveyId, row.n]));
  return {
    'surveys.jsonl': rows.map((survey) => {
      const own = questions.filter((question) => question.surveyId === survey.id);
      const results = surveyResults(
        own,
        answers.filter((answer) => answer.surveyId === survey.id),
        survey.answered,
      );
      return {
        ...survey,
        asked: askedOf.get(survey.id) ?? 0,
        questions: own.map(({ surveyId: _survey, ...question }) => ({
          ...question,
          // An open survey's totals could say who answered what: none until it closes.
          result:
            survey.state === 'closed'
              ? (results.questions?.find((result) => result.questionId === question.id) ?? null)
              : null,
        })),
      };
    }),
  };
}
