import {
  type AuditActor,
  type Executor,
  meetingAttendees,
  meetingPapers,
  meetings,
  memberNow,
  notify,
  recordAudit,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  lastMeetingStart,
  mayResendPapers,
  type NotificationChange,
  type PaperReader,
  papersToTell,
} from '@robis/shared';
import { and, count, eq } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { recordSentVersions } from './paper-sent-versions.ts';
import { type PaperMeeting, visiblePapers } from './papers.ts';

/**
 * Sending a meeting's papers: everyone asked to it who has not declined
 * and is still in the workspace hears that they are ready, in the inbox
 * and, as their settings for meeting notices say, by email, each with how
 * many of the papers they may open. Someone who may open none of them is
 * not told. Once a day at most, and never for a meeting called off or
 * already started (for a weekly meeting, its last week). Each paper's
 * words are kept as sent, so one changed after shows so to whoever may
 * send them. Runs in the caller's transaction, the meeting locked.
 */

/** When the papers were last sent, and whether the meeting may have them sent now. */
async function sendState(tx: Tx, workspaceId: string, meetingId: string) {
  const [row] = await tx
    .select({
      startsAt: meetings.startsAt,
      durationMinutes: meetings.durationMinutes,
      timeZone: meetings.timeZone,
      repeatCount: meetings.repeatCount,
      canceledAt: meetings.canceledAt,
      papersSentAt: meetings.papersSentAt,
    })
    .from(meetings)
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)));
  if (!row) throw ApiError.notFound('Meeting not found');
  return row;
}

/**
 * When the papers were last sent, refusing a meeting called off or
 * started: nobody hears of its papers then.
 */
export async function assertMeetingAhead(
  tx: Tx,
  at: { workspaceId: string; meetingId: string; now: Date },
): Promise<{ papersSentAt: Date | null }> {
  const state = await sendState(tx, at.workspaceId, at.meetingId);
  if (state.canceledAt) throw ApiError.conflict('That meeting was cancelled', 'meeting_canceled');
  // A weekly meeting's papers go out until its last week has started.
  if (lastMeetingStart(state).getTime() <= at.now.getTime()) {
    throw ApiError.conflict('That meeting has started', 'meeting_started');
  }
  return { papersSentAt: state.papersSentAt };
}

/** Refuse a meeting called off, started, sent within the day, or with no papers. */
async function assertSendable(
  tx: Tx,
  at: { workspaceId: string; meetingId: string; now: Date },
): Promise<void> {
  const { workspaceId, meetingId, now } = at;
  const state = await assertMeetingAhead(tx, at);
  if (!mayResendPapers(state.papersSentAt, now)) {
    throw ApiError.conflict('The papers were sent less than a day ago', 'papers_sent_recently');
  }
  const [papers] = await tx
    .select({ n: count() })
    .from(meetingPapers)
    .where(and(eq(meetingPapers.workspaceId, workspaceId), eq(meetingPapers.meetingId, meetingId)));
  if ((papers?.n ?? 0) === 0) {
    throw ApiError.conflict('This meeting has no papers to send', 'no_papers');
  }
}

/** The people (not agents) asked to the meeting who are in the workspace today, with their answer. */
export async function askedPeople(db: Executor, workspaceId: string, meetingId: string) {
  return db
    .select({ userId: meetingAttendees.userId, response: meetingAttendees.response })
    .from(meetingAttendees)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, meetingAttendees.userId),
        memberNow(),
      ),
    )
    .innerJoin(users, eq(users.id, meetingAttendees.userId))
    .where(and(eq(meetingAttendees.meetingId, meetingId), eq(users.kind, 'human')));
}

/** The people asked, as `askedPeople`, with how many of its papers each may open. */
async function readersOf(db: Executor, workspaceId: string, meetingId: string) {
  const asked = await askedPeople(db, workspaceId, meetingId);
  const readers: PaperReader[] = [];
  for (const one of asked) {
    const papers = await visiblePapers(db, workspaceId, meetingId, one.userId);
    readers.push({ ...one, papers: papers.length });
  }
  return readers;
}

/** Send the papers now; when, and how many people were told. */
export async function sendPapers(
  tx: Tx,
  actor: AuditActor & { id: string },
  at: { workspaceId: string; meeting: PaperMeeting; now: Date },
): Promise<{ papersSentAt: Date; told: number }> {
  const { workspaceId, meeting, now } = at;
  await assertSendable(tx, { workspaceId, meetingId: meeting.id, now });
  const told = papersToTell(await readersOf(tx, workspaceId, meeting.id), actor.id);
  // Nobody to tell: nothing is sent, so the day's wait does not start.
  if (told.length === 0) {
    throw ApiError.conflict('Nobody asked to this meeting would hear of them', 'no_recipients');
  }

  await tx
    .update(meetings)
    .set({ papersSentAt: now })
    .where(and(eq(meetings.id, meeting.id), eq(meetings.workspaceId, workspaceId)));
  // The words as sent, so a paper changed after shows so to whoever may send them.
  await recordSentVersions(tx, { workspaceId, meetingId: meeting.id });
  // Counts only: which papers, and who may open which, stay off the trail.
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'meeting',
    entityId: meeting.id,
    eventType: 'meeting.papers_sent',
    payload: { title: meeting.title, told: told.length },
  });
  await notify(
    tx,
    told.map(({ userId, papers }) => ({
      userId,
      workspaceId,
      actorId: actor.id,
      kind: 'meeting',
      entityType: 'meeting',
      entityId: meeting.id,
      // Once for each sending: sent again a day on, it is news again.
      dedupeKey: `meeting:${meeting.id}:papers_sent:${now.getTime()}`,
      payload: {
        meetingId: meeting.id,
        title: meeting.title,
        change: 'papers_sent' satisfies NotificationChange,
        papers,
      },
    })),
  );
  // Everyone it was for, whatever their own settings say: how many turned
  // meeting notices off stays theirs.
  return { papersSentAt: now, told: told.length };
}
