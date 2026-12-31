import {
  type Database,
  memberNow,
  surveyPeople,
  surveys,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { MY_SURVEYS_SHOWN } from '@robis/shared';
import { and, asc, eq, gte, isNull, ne } from 'drizzle-orm';

type Reader = { id: string; hasTwoFactor: boolean };

/**
 * Your day's surveys: those you are asked and have not answered that are
 * still open on `today` (a UTC day, as closing days are), in every
 * workspace you are in today as a member (not where two-factor is required
 * until you have it). The soonest closing first.
 */
export async function mySurveys(db: Database, user: Reader, today: string) {
  return db
    .select({
      surveyId: surveys.id,
      title: surveys.title,
      workspaceId: surveys.workspaceId,
      workspaceName: workspaces.name,
      closesOn: surveys.closesOn,
    })
    .from(surveyPeople)
    .innerJoin(surveys, eq(surveys.id, surveyPeople.surveyId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, surveys.workspaceId),
        eq(workspaceMembers.userId, user.id),
        memberNow(),
        ne(workspaceMembers.role, 'GUEST'),
      ),
    )
    .innerJoin(workspaces, eq(workspaces.id, surveys.workspaceId))
    .where(
      and(
        eq(surveyPeople.userId, user.id),
        isNull(surveyPeople.answeredOn),
        eq(surveys.state, 'open'),
        gte(surveys.closesOn, today),
        user.hasTwoFactor ? undefined : eq(workspaces.requireTwoFactor, false),
      ),
    )
    .orderBy(asc(surveys.closesOn), asc(surveys.createdAt))
    .limit(MY_SURVEYS_SHOWN);
}
