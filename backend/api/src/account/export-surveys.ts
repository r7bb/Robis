import {
  type Executor,
  memberNow,
  surveyPeople,
  surveys,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { SURVEY_COPY_NOTE } from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';

/** More than any one person is asked; a bound all the same. */
const ROWS_MAX = 2_000;

/**
 * Surveys in a person's own copy: each one they were asked, its closing
 * day and state, and the day they answered, if they did. The title only
 * while they are in its workspace today. What they answered cannot be
 * here: answers are kept without a name, and the copy says so.
 */
export async function surveysAskedOf(db: Executor, userId: string) {
  const rows = await db
    .select({
      workspace: workspaces.name,
      title: surveys.title,
      member: workspaceMembers.userId,
      closesOn: surveys.closesOn,
      state: surveys.state,
      answeredOn: surveyPeople.answeredOn,
    })
    .from(surveyPeople)
    .innerJoin(surveys, eq(surveys.id, surveyPeople.surveyId))
    .innerJoin(workspaces, eq(workspaces.id, surveys.workspaceId))
    .leftJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, surveys.workspaceId),
        eq(workspaceMembers.userId, userId),
        memberNow(),
      ),
    )
    .where(eq(surveyPeople.userId, userId))
    .orderBy(asc(workspaces.name), asc(surveys.createdAt))
    .limit(ROWS_MAX);
  return {
    note: SURVEY_COPY_NOTE,
    surveys: rows.map(({ member, title, ...row }) => ({
      ...row,
      title: member ? title : null,
    })),
  };
}
