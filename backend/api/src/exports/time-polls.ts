import {
  type Executor,
  timePollAnswers,
  timePollOptions,
  timePollPeople,
  timePolls,
} from '@robis/database';
import { asc, count, eq } from 'drizzle-orm';

/**
 * "Find a time" polls in a workspace export: each poll, how many people it
 * asked, and its candidate times with how many said yes, if need be or no.
 * Who gave which answer stays out, as the app never shows it either: each
 * person sees their own answers and everyone sees the counts.
 */
export async function timePollRows(db: Executor, workspaceId: string) {
  const [polls, options, tallies, asked] = await Promise.all([
    db
      .select()
      .from(timePolls)
      .where(eq(timePolls.workspaceId, workspaceId))
      .orderBy(asc(timePolls.createdAt)),
    db
      .select({
        id: timePollOptions.id,
        pollId: timePollOptions.pollId,
        startsAt: timePollOptions.startsAt,
      })
      .from(timePollOptions)
      .where(eq(timePollOptions.workspaceId, workspaceId))
      .orderBy(asc(timePollOptions.startsAt)),
    db
      .select({ optionId: timePollAnswers.optionId, answer: timePollAnswers.answer, n: count() })
      .from(timePollAnswers)
      .where(eq(timePollAnswers.workspaceId, workspaceId))
      .groupBy(timePollAnswers.optionId, timePollAnswers.answer),
    db
      .select({ pollId: timePollPeople.pollId, n: count() })
      .from(timePollPeople)
      .where(eq(timePollPeople.workspaceId, workspaceId))
      .groupBy(timePollPeople.pollId),
  ]);
  const counted = new Map(tallies.map((row) => [`${row.optionId}:${row.answer}`, row.n]));
  const tally = (id: string, answer: string) => counted.get(`${id}:${answer}`) ?? 0;
  const askedOf = new Map(asked.map((row) => [row.pollId, row.n]));
  return {
    'time-polls.jsonl': polls.map((poll) => ({
      ...poll,
      asked: askedOf.get(poll.id) ?? 0,
      options: options
        .filter((option) => option.pollId === poll.id)
        .map((option) => ({
          startsAt: option.startsAt,
          yes: tally(option.id, 'yes'),
          maybe: tally(option.id, 'maybe'),
          no: tally(option.id, 'no'),
        })),
    })),
  };
}
