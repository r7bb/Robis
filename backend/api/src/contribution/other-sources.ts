import {
  asks,
  auditEntryVisibleTo,
  auditEvents,
  documents,
  documentVisibleTo,
  type Executor,
  issues,
  meetingAttendees,
  meetings,
  projectRowVisibleTo,
  projects,
  spaceReplies,
  spaceThreads,
  type Tx,
  timeEntries,
  writingInPeriod,
} from '@robis/database';
import { CONTRIBUTION_DECISION_ACTIONS, periodBounds } from '@robis/shared';
import { and, between, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import {
  type Asked,
  firstOfEach,
  type Item,
  itemOf,
  payloadOf,
  textField,
  within,
} from './items.ts';

/**
 * The contribution record's other categories: documents, decisions,
 * answers, meetings, meeting notes and time logged. Every read keeps to the
 * workspace.
 */

/** The start of a UTC day, for an event that is known only to the day. */
function dayStart(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

/**
 * Documents: those they wrote in during the period, with the characters
 * put in and taken out, and only documents the reader may see. Writing is
 * kept by the UTC day, so the period's dates are read as those days in
 * any zone. Read in the caller's repeatable read transaction; `partial`
 * when more documents waited to be replayed than one request does.
 */
export async function documentsOf(
  tx: Tx,
  asked: Asked,
): Promise<{ items: Item[]; partial: boolean }> {
  const days = periodBounds(asked.from, asked.to);
  const { writing, partial } = await writingInPeriod(tx, {
    workspaceId: asked.workspaceId,
    userId: asked.subjectId,
    viewerId: asked.viewerId,
    from: days.start,
    to: days.end,
  });
  if (writing.length === 0) return { items: [], partial };
  const titles = await tx
    .select({ id: documents.id, title: documents.title })
    .from(documents)
    .where(
      and(
        eq(documents.workspaceId, asked.workspaceId),
        inArray(
          documents.id,
          writing.map((written) => written.documentId),
        ),
        documentVisibleTo(asked.viewerId),
      ),
    );
  const titleOf = new Map(titles.map((row) => [row.id, row.title]));
  const items = writing.flatMap(({ documentId, inserted, removed, lastDay }) => {
    const title = titleOf.get(documentId);
    if (title === undefined) return [];
    const item = itemOf(dayStart(lastDay), { type: 'document', id: documentId, title });
    return [{ ...item, written: { inserted, removed } }];
  });
  return { items, partial };
}

/** Decisions: those they proposed or made, by the trail's decision actions. */
export async function decisionsOf(db: Executor, asked: Asked): Promise<Item[]> {
  if (CONTRIBUTION_DECISION_ACTIONS.length === 0) return [];
  const rows = await db
    .select({
      at: auditEvents.createdAt,
      action: auditEvents.eventType,
      id: auditEvents.entityId,
      payload: auditEvents.payload,
    })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.workspaceId, asked.workspaceId),
        eq(auditEvents.actorId, asked.subjectId),
        inArray(auditEvents.eventType, [...CONTRIBUTION_DECISION_ACTIONS]),
        within(auditEvents.createdAt, asked),
        // A decision on a private board the reader is not on is not named.
        auditEntryVisibleTo(asked.viewerId, asked.workspaceId),
      ),
    )
    .orderBy(desc(auditEvents.seq));
  return rows.map(({ at, action, id, payload }) =>
    itemOf(at, { type: 'decision', id, title: textField(payloadOf(payload), 'title') }, action),
  );
}

/**
 * Answers: their replies marked as the answer to a question in Spaces, and
 * the asks put to them in chat that were answered, in the period.
 */
export async function answersOf(db: Executor, asked: Asked): Promise<Item[]> {
  const [threads, answered] = await Promise.all([
    db
      .select({
        id: spaceThreads.id,
        spaceId: spaceThreads.spaceId,
        title: spaceThreads.title,
        at: spaceThreads.solvedAt,
      })
      .from(spaceThreads)
      .innerJoin(
        spaceReplies,
        and(
          eq(spaceReplies.id, spaceThreads.solvedReplyId),
          eq(spaceReplies.workspaceId, spaceThreads.workspaceId),
        ),
      )
      .where(
        and(
          eq(spaceThreads.workspaceId, asked.workspaceId),
          eq(spaceReplies.authorId, asked.subjectId),
          within(spaceThreads.solvedAt, asked),
        ),
      ),
    db
      .select({ channelId: asks.channelId, messageId: asks.messageId, at: asks.resolvedAt })
      .from(asks)
      .where(
        and(
          eq(asks.workspaceId, asked.workspaceId),
          eq(asks.askedOfId, asked.subjectId),
          within(asks.resolvedAt, asked),
        ),
      ),
  ]);
  return [
    ...threads.flatMap(({ at, id, spaceId, title }) =>
      at ? [itemOf(at, { type: 'thread', id, spaceId, title }, 'thread')] : [],
    ),
    ...answered.flatMap(({ at, channelId, messageId }) =>
      at ? [itemOf(at, { type: 'ask', channelId, messageId }, 'ask')] : [],
    ),
  ];
}

/**
 * Meetings: those they said yes to that took place in the period, a weekly
 * one once. Robis knows they said yes, not that they went.
 */
export async function meetingsOf(db: Executor, asked: Asked): Promise<Item[]> {
  const rows = await db
    .select({ id: meetings.id, title: meetings.title, at: meetings.startsAt })
    .from(meetingAttendees)
    .innerJoin(meetings, eq(meetings.id, meetingAttendees.meetingId))
    .where(
      and(
        eq(meetings.workspaceId, asked.workspaceId),
        eq(meetingAttendees.userId, asked.subjectId),
        eq(meetingAttendees.response, 'yes'),
        isNull(meetings.canceledAt),
        lt(meetings.startsAt, asked.end),
        gte(meetings.lastStartsAt, asked.start),
      ),
    );
  return rows.map(({ id, title, at }) => itemOf(at, { type: 'meeting', id, title }));
}

/** Meeting notes: meetings whose notes they saved in the period, each once. */
export async function meetingNotesOf(db: Executor, asked: Asked): Promise<Item[]> {
  const rows = await db
    .select({ id: meetings.id, title: meetings.title, at: auditEvents.createdAt })
    .from(auditEvents)
    .innerJoin(
      meetings,
      and(eq(meetings.id, auditEvents.entityId), eq(meetings.workspaceId, auditEvents.workspaceId)),
    )
    .where(
      and(
        eq(auditEvents.workspaceId, asked.workspaceId),
        eq(auditEvents.eventType, 'meeting.notes_saved'),
        eq(auditEvents.actorId, asked.subjectId),
        within(auditEvents.createdAt, asked),
      ),
    )
    .orderBy(desc(auditEvents.seq));
  return firstOfEach(rows, (row) => row.id).map(({ id, title, at }) =>
    itemOf(at, { type: 'meeting', id, title }),
  );
}

/** Time logged: each entry of theirs on a day in the period, as they logged it. */
export async function timeOf(db: Executor, asked: Asked): Promise<Item[]> {
  const rows = await db
    .select({
      spentOn: timeEntries.spentOn,
      minutes: timeEntries.minutes,
      id: issues.id,
      key: sql<string>`${projects.key} || '-' || ${issues.number}`,
      title: issues.title,
    })
    .from(timeEntries)
    .innerJoin(
      issues,
      and(eq(issues.id, timeEntries.issueId), eq(issues.workspaceId, timeEntries.workspaceId)),
    )
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(
        eq(timeEntries.workspaceId, asked.workspaceId),
        eq(timeEntries.userId, asked.subjectId),
        between(timeEntries.spentOn, asked.from, asked.to),
        // Time on a private board the reader is not on is left out.
        projectRowVisibleTo(asked.viewerId),
      ),
    );
  return rows.map(({ spentOn, minutes, id, key, title }) => ({
    ...itemOf(dayStart(spentOn), { type: 'issue', id, key, title }),
    minutes,
  }));
}
