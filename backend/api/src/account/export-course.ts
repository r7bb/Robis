import { courseConsents, type Executor, workspaceMembers, workspaces } from '@robis/database';
import { COURSE_ANSWERS, type CourseAnswer } from '@robis/shared';
import { and, asc, eq, isNotNull } from 'drizzle-orm';

/** More workspaces than any account is in; a bound all the same. */
const ROWS_MAX = 1_000;

const isAnswer = (value: string): value is CourseAnswer =>
  (COURSE_ANSWERS as readonly string[]).includes(value);

/**
 * Course mode in a person's own copy (D5): their answers, in which
 * workspace, to which words and when; and where they are the observer.
 */
export async function courseOf(db: Executor, userId: string) {
  const [answers, observing] = await Promise.all([
    db
      .select({
        workspace: workspaces.name,
        answer: courseConsents.answer,
        version: courseConsents.version,
        answeredAt: courseConsents.answeredAt,
      })
      .from(courseConsents)
      .innerJoin(workspaces, eq(workspaces.id, courseConsents.workspaceId))
      .where(eq(courseConsents.userId, userId))
      .orderBy(asc(workspaces.name))
      .limit(ROWS_MAX),
    db
      .select({ workspace: workspaces.name, since: workspaceMembers.observerSince })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(and(eq(workspaceMembers.userId, userId), isNotNull(workspaceMembers.observerSince)))
      .orderBy(asc(workspaces.name))
      .limit(ROWS_MAX),
  ]);
  return {
    courseAnswers: answers.flatMap(({ answer, ...row }) =>
      isAnswer(answer) ? [{ ...row, answer }] : [],
    ),
    observing: observing.flatMap(({ workspace, since }) => (since ? [{ workspace, since }] : [])),
  };
}
