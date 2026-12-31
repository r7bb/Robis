import {
  type Executor,
  memberNow,
  timePollAnswers,
  timePollOptions,
  timePollPeople,
  timePolls,
  users,
  workspaceMembers,
} from '@robis/database';
import { isUuid, TIME_POLL_CLOSED_KEPT_DAYS, type TimePollAnswer } from '@robis/shared';
import {
  type AnyColumn,
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  or,
  sql,
} from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/**
 * "Find a time" polls as each reader sees them. A poll shows to the people
 * it asks; its maker and admins may also act on it by its id. Only people
 * in the workspace today count, in the tallies and among who has answered,
 * as meeting papers count their readers.
 */

export type PollRow = typeof timePolls.$inferSelect;

/** What the asker may do with a poll: answer it if asked, and manage it as its maker or an admin. */
export type Viewer = { id: string; mayManage: (poll: PollRow) => boolean };

const pollNotFound = () => ApiError.notFound('Poll not found');

/** Whether the person is among the people a poll asks. */
const askedSql = (pollId: AnyColumn, userId: string) =>
  sql`exists (select 1 from ${timePollPeople} p where p.poll_id = ${pollId} and p.user_id = ${userId}::uuid)`;

/**
 * The poll in this workspace, held for the rest of the transaction (for
 * update by whoever changes the poll, shared by whoever answers it), with
 * whether the viewer is asked. A poll the viewer neither is asked to nor
 * may manage is not found, as one in another workspace is.
 */
export async function pollIn(
  tx: Executor,
  workspaceId: string,
  pollId: string,
  viewer: Viewer,
  lock: 'update' | 'share',
): Promise<PollRow & { asked: boolean }> {
  if (!isUuid(pollId)) throw pollNotFound();
  const [poll] = await tx
    .select()
    .from(timePolls)
    .where(and(eq(timePolls.id, pollId), eq(timePolls.workspaceId, workspaceId)))
    .for(lock);
  if (!poll) throw pollNotFound();
  const [mine] = await tx
    .select({ userId: timePollPeople.userId })
    .from(timePollPeople)
    .where(and(eq(timePollPeople.pollId, pollId), eq(timePollPeople.userId, viewer.id)));
  const asked = mine !== undefined;
  if (!asked && !viewer.mayManage(poll)) throw pollNotFound();
  return { ...poll, asked };
}

/** The candidate times, soonest first, with each answer counted from people in the workspace today. */
async function optionsOf(db: Executor, workspaceId: string, pollIds: string[]) {
  const [options, tallies] = await Promise.all([
    db
      .select({
        id: timePollOptions.id,
        pollId: timePollOptions.pollId,
        startsAt: timePollOptions.startsAt,
      })
      .from(timePollOptions)
      .where(
        and(eq(timePollOptions.workspaceId, workspaceId), inArray(timePollOptions.pollId, pollIds)),
      )
      .orderBy(asc(timePollOptions.startsAt)),
    db
      .select({ optionId: timePollAnswers.optionId, answer: timePollAnswers.answer, n: count() })
      .from(timePollAnswers)
      .innerJoin(
        workspaceMembers,
        and(
          eq(workspaceMembers.workspaceId, timePollAnswers.workspaceId),
          eq(workspaceMembers.userId, timePollAnswers.userId),
          memberNow(),
        ),
      )
      .where(
        and(eq(timePollAnswers.workspaceId, workspaceId), inArray(timePollAnswers.pollId, pollIds)),
      )
      .groupBy(timePollAnswers.optionId, timePollAnswers.answer),
  ]);
  const counted = new Map(tallies.map((row) => [`${row.optionId}:${row.answer}`, row.n]));
  const tally = (id: string, answer: TimePollAnswer) => counted.get(`${id}:${answer}`) ?? 0;
  return options.map((option) => ({
    ...option,
    yes: tally(option.id, 'yes'),
    maybe: tally(option.id, 'maybe'),
    no: tally(option.id, 'no'),
  }));
}

/** The people asked who are in the workspace today, by name, and whether each has answered. */
async function peopleOf(db: Executor, workspaceId: string, pollIds: string[]) {
  return db
    .select({
      pollId: timePollPeople.pollId,
      id: timePollPeople.userId,
      name: users.name,
      answered: sql<boolean>`exists (select 1 from ${timePollAnswers} a
        where a.poll_id = ${timePollPeople.pollId} and a.user_id = ${timePollPeople.userId})`,
    })
    .from(timePollPeople)
    .innerJoin(users, eq(users.id, timePollPeople.userId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, timePollPeople.workspaceId),
        eq(workspaceMembers.userId, timePollPeople.userId),
        memberNow(),
      ),
    )
    .where(
      and(eq(timePollPeople.workspaceId, workspaceId), inArray(timePollPeople.pollId, pollIds)),
    )
    .orderBy(asc(users.name));
}

/** The viewer's own answers. */
async function answersOf(db: Executor, pollIds: string[], viewerId: string) {
  return db
    .select({
      pollId: timePollAnswers.pollId,
      optionId: timePollAnswers.optionId,
      answer: timePollAnswers.answer,
    })
    .from(timePollAnswers)
    .where(and(inArray(timePollAnswers.pollId, pollIds), eq(timePollAnswers.userId, viewerId)));
}

/** Of these id-keyed rows, those for one poll, without the key. */
function ofPoll<T extends { pollId: string }>(rows: readonly T[], pollId: string) {
  return rows.filter((row) => row.pollId === pollId).map(({ pollId: _poll, ...row }) => row);
}

/** Polls as the viewer reads them, in the order given. */
async function viewsOf(
  db: Executor,
  workspaceId: string,
  polls: readonly (PollRow & { createdByName: string | null })[],
  viewer: Viewer,
) {
  if (polls.length === 0) return [];
  const ids = polls.map((poll) => poll.id);
  const [options, people, mine] = await Promise.all([
    optionsOf(db, workspaceId, ids),
    peopleOf(db, workspaceId, ids),
    answersOf(db, ids, viewer.id),
  ]);
  return polls.map((poll) => {
    const asked = ofPoll(people, poll.id);
    return {
      id: poll.id,
      title: poll.title,
      note: poll.note,
      durationMinutes: poll.durationMinutes,
      timeZone: poll.timeZone,
      createdAt: poll.createdAt,
      createdByName: poll.createdByName,
      closedAt: poll.closedAt,
      meetingId: poll.meetingId,
      options: ofPoll(options, poll.id),
      people: asked,
      myAnswers: ofPoll(mine, poll.id),
      asked: asked.some((person) => person.id === viewer.id),
      canClose: viewer.mayManage(poll),
    };
  });
}

const withMaker = {
  poll: timePolls,
  createdByName: users.name,
};

/** The polls the viewer is asked to: every open one, and those closed lately; open first, newest first. */
export async function pollsFor(db: Executor, workspaceId: string, viewer: Viewer, now: Date) {
  const since = new Date(now.getTime() - TIME_POLL_CLOSED_KEPT_DAYS * 86_400_000);
  const rows = await db
    .select(withMaker)
    .from(timePolls)
    .leftJoin(users, eq(users.id, timePolls.createdBy))
    .where(
      and(
        eq(timePolls.workspaceId, workspaceId),
        askedSql(timePolls.id, viewer.id),
        or(isNull(timePolls.closedAt), gt(timePolls.closedAt, since)),
      ),
    )
    .orderBy(sql`${timePolls.closedAt} is not null`, desc(timePolls.createdAt))
    .limit(100);
  return viewsOf(
    db,
    workspaceId,
    rows.map((row) => ({ ...row.poll, createdByName: row.createdByName })),
    viewer,
  );
}

/** One poll as the viewer reads it. */
export async function pollView(db: Executor, workspaceId: string, pollId: string, viewer: Viewer) {
  const rows = await db
    .select(withMaker)
    .from(timePolls)
    .leftJoin(users, eq(users.id, timePolls.createdBy))
    .where(and(eq(timePolls.id, pollId), eq(timePolls.workspaceId, workspaceId)));
  const [view] = await viewsOf(
    db,
    workspaceId,
    rows.map((row) => ({ ...row.poll, createdByName: row.createdByName })),
    viewer,
  );
  if (!view) throw pollNotFound();
  return view;
}
