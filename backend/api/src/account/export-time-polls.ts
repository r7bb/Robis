import { type Executor, timePollAnswers, timePollOptions, workspaces } from '@robis/database';
import { asc, eq } from 'drizzle-orm';

/** More answers than any account gives; a bound all the same. */
const ANSWERS_MAX = 2_000;

/**
 * Your answers to "find a time" polls: where, the time offered, what you
 * said of it and when. Never the poll's title or note, which are the
 * workspace's words, as a room poll's question stays out.
 */
export async function timePollAnswersOf(db: Executor, userId: string) {
  return db
    .select({
      workspace: workspaces.name,
      startsAt: timePollOptions.startsAt,
      answer: timePollAnswers.answer,
      answeredAt: timePollAnswers.answeredAt,
    })
    .from(timePollAnswers)
    .innerJoin(timePollOptions, eq(timePollOptions.id, timePollAnswers.optionId))
    .innerJoin(workspaces, eq(workspaces.id, timePollAnswers.workspaceId))
    .where(eq(timePollAnswers.userId, userId))
    .orderBy(asc(workspaces.name), asc(timePollOptions.startsAt))
    .limit(ANSWERS_MAX);
}
