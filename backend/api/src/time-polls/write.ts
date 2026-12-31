import {
  type AuditActor,
  memberNow,
  notifications,
  notify,
  recordAudit,
  type Tx,
  timePollAnswers,
  timePollOptions,
  timePollPeople,
  timePolls,
  users,
  workspaceMembers,
} from '@robis/database';
import type { NotificationChange, TimePollAnswer } from '@robis/shared';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { insertMeeting } from '../meetings/create.ts';
import type { PollRow } from './read.ts';

/**
 * Changes to "find a time" polls, each inside the caller's transaction
 * with the poll held. The trail records a poll made, scheduled, closed or
 * deleted; each answer is the person's own and changed at will, so, as
 * with votes in a room poll, answers are not recorded there.
 */

type Actor = AuditActor & { id: string };

export type NewPoll = {
  title: string;
  note: string | null;
  durationMinutes: number;
  timeZone: string;
  options: readonly Date[];
  peopleIds: readonly string[];
};

const closedAlready = () => ApiError.conflict('That poll is already closed', 'poll_closed');

/**
 * Of the people named, those in the workspace today who are people, not
 * agents (an agent cannot answer). Anyone else named refuses the poll:
 * the same answer for an id that is nobody as for one in another workspace.
 */
async function assertPeopleHere(tx: Tx, workspaceId: string, ids: readonly string[]) {
  if (ids.length === 0) return;
  const rows = await tx
    .select({ id: workspaceMembers.userId })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.userId, [...ids]),
        ne(users.kind, 'agent'),
        memberNow(),
      ),
    );
  if (rows.length !== ids.length) {
    throw ApiError.badRequest('Ask only people in this workspace', 'person_not_found');
  }
}

/** Refuse a time that has come already: a poll offers times still ahead. */
export function assertAhead(times: readonly Date[], now: Date) {
  if (times.some((time) => time.getTime() <= now.getTime())) {
    throw ApiError.badRequest('Offer only times still to come', 'time_in_past');
  }
}

/** Tell the people asked, its maker aside, that a poll waits for their answers. */
async function tellAsked(tx: Tx, workspaceId: string, poll: PollRow, people: readonly string[]) {
  await notify(
    tx,
    people.map((userId) => ({
      userId,
      workspaceId,
      actorId: poll.createdBy,
      kind: 'meeting',
      entityType: 'time_poll',
      entityId: poll.id,
      dedupeKey: `time_poll:${poll.id}:asked`,
      payload: { pollId: poll.id, title: poll.title, change: 'poll' satisfies NotificationChange },
    })),
  );
}

/** Make a poll, its times soonest first, asking the maker and the people named. */
export async function createPoll(
  tx: Tx,
  actor: Actor,
  workspaceId: string,
  input: NewPoll,
): Promise<string> {
  const others = [...new Set(input.peopleIds)].filter((id) => id !== actor.id);
  await assertPeopleHere(tx, workspaceId, others);
  const [poll] = await tx
    .insert(timePolls)
    .values({
      workspaceId,
      title: input.title,
      note: input.note,
      durationMinutes: input.durationMinutes,
      timeZone: input.timeZone,
      createdBy: actor.id,
    })
    .returning();
  const times = [...input.options].sort((a, b) => a.getTime() - b.getTime());
  await tx
    .insert(timePollOptions)
    .values(
      times.map((startsAt, position) => ({ pollId: poll!.id, workspaceId, startsAt, position })),
    );
  await tx
    .insert(timePollPeople)
    .values([actor.id, ...others].map((userId) => ({ pollId: poll!.id, workspaceId, userId })));
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'time_poll',
    entityId: poll!.id,
    eventType: 'time_poll.created',
    payload: { title: poll!.title, times: times.length, asked: others.length },
  });
  await tellAsked(tx, workspaceId, poll!, others);
  return poll!.id;
}

/** Of these times, refuse any that is not one of the poll's. */
async function optionsIn(tx: Tx, pollId: string, ids: readonly string[]) {
  const rows = await tx
    .select({ id: timePollOptions.id, startsAt: timePollOptions.startsAt })
    .from(timePollOptions)
    .where(and(eq(timePollOptions.pollId, pollId), inArray(timePollOptions.id, [...ids])));
  if (rows.length !== ids.length) {
    throw ApiError.badRequest('That time is not one of this poll’s', 'option_not_found');
  }
  return rows;
}

/** Set some of the asker's answers to an open poll; a time left out keeps the answer it had. */
export async function answerPoll(
  tx: Tx,
  poll: PollRow,
  userId: string,
  answers: readonly { optionId: string; answer: TimePollAnswer }[],
) {
  if (poll.closedAt) throw closedAlready();
  await optionsIn(
    tx,
    poll.id,
    answers.map((one) => one.optionId),
  );
  await tx
    .insert(timePollAnswers)
    .values(
      answers.map((one) => ({
        pollId: poll.id,
        optionId: one.optionId,
        workspaceId: poll.workspaceId,
        userId,
        answer: one.answer,
      })),
    )
    .onConflictDoUpdate({
      target: [timePollAnswers.optionId, timePollAnswers.userId],
      set: { answer: sql`excluded.answer`, answeredAt: sql`now()` },
    });
}

/** The people a poll asks who are in the workspace today. */
async function peopleHere(tx: Tx, poll: PollRow) {
  const rows = await tx
    .select({ id: timePollPeople.userId })
    .from(timePollPeople)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, timePollPeople.workspaceId),
        eq(workspaceMembers.userId, timePollPeople.userId),
        memberNow(),
      ),
    )
    .where(eq(timePollPeople.pollId, poll.id));
  return rows.map((row) => row.id);
}

/**
 * Make the meeting at one of an open poll's times, the one way a meeting
 * is made (`insertMeeting`): its title, its note as the agenda, its length
 * and zone, and the people asked who are still here; whoever schedules it
 * organises it. The poll closes, keeping the meeting, and the people asked
 * hear when it is.
 */
export async function schedulePoll(
  tx: Tx,
  actor: Actor,
  poll: PollRow,
  change: { optionId: string; now: Date },
): Promise<{ id: string; title: string; startsAt: Date }> {
  if (poll.closedAt) throw closedAlready();
  const [option] = await optionsIn(tx, poll.id, [change.optionId]);
  assertAhead([option!.startsAt], change.now);
  const people = await peopleHere(tx, poll);
  const meeting = await insertMeeting(
    tx,
    actor,
    poll.workspaceId,
    {
      title: poll.title,
      agenda: poll.note,
      startsAt: option!.startsAt,
      durationMinutes: poll.durationMinutes,
      joinUrl: null,
      timeZone: poll.timeZone,
      repeatCount: null,
    },
    people,
  );
  await tx
    .update(timePolls)
    .set({ closedAt: change.now, meetingId: meeting.id })
    .where(eq(timePolls.id, poll.id));
  await recordAudit(tx, actor, {
    workspaceId: poll.workspaceId,
    entityType: 'time_poll',
    entityId: poll.id,
    eventType: 'time_poll.scheduled',
    payload: { title: poll.title, startsAt: meeting.startsAt.toISOString(), meetingId: meeting.id },
  });
  await notify(
    tx,
    people
      .filter((id) => id !== actor.id)
      .map((userId) => ({
        userId,
        workspaceId: poll.workspaceId,
        actorId: actor.id,
        kind: 'meeting',
        entityType: 'meeting',
        entityId: meeting.id,
        dedupeKey: `time_poll:${poll.id}:scheduled`,
        payload: {
          meetingId: meeting.id,
          title: meeting.title,
          startsAt: meeting.startsAt.toISOString(),
          change: 'scheduled' satisfies NotificationChange,
        },
      })),
  );
  return meeting;
}

/** Close an open poll without a meeting. */
export async function closePoll(tx: Tx, actor: Actor, poll: PollRow, now: Date) {
  if (poll.closedAt) throw closedAlready();
  await tx.update(timePolls).set({ closedAt: now }).where(eq(timePolls.id, poll.id));
  await recordAudit(tx, actor, {
    workspaceId: poll.workspaceId,
    entityType: 'time_poll',
    entityId: poll.id,
    eventType: 'time_poll.closed',
    payload: { title: poll.title },
  });
}

/** Delete a poll, its times, people and answers, and the notices that asked people to it. */
export async function deletePoll(tx: Tx, actor: Actor, poll: PollRow) {
  await tx
    .delete(notifications)
    .where(and(eq(notifications.entityType, 'time_poll'), eq(notifications.entityId, poll.id)));
  await tx.delete(timePolls).where(eq(timePolls.id, poll.id));
  await recordAudit(tx, actor, {
    workspaceId: poll.workspaceId,
    entityType: 'time_poll',
    entityId: poll.id,
    eventType: 'time_poll.deleted',
    payload: { title: poll.title },
  });
}
