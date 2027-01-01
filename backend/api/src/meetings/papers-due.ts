import { type AuditActor, type Executor, meetings, recordAudit, type Tx } from '@robis/database';
import { type PapersDueMeeting, papersDueAllowed, papersDueLatestOn } from '@robis/shared';
import { and, eq, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import type { PaperMeeting } from './papers.ts';

/**
 * A meeting's papers deadline: the day, in its own time zone, by which
 * each presenter links the paper their agenda item rests on. Its organiser
 * or an admin sets it with the agenda, on or before the meeting's day (for
 * a weekly meeting, its last week's); null clears it. Each change is on
 * the trail, as agenda changes are.
 */

/** The meeting as its papers deadline reads it, or a 404. */
export async function papersDueMeeting(
  db: Executor,
  workspaceId: string,
  meetingId: string,
): Promise<PapersDueMeeting> {
  const [row] = await db
    .select({
      startsAt: meetings.startsAt,
      durationMinutes: meetings.durationMinutes,
      timeZone: meetings.timeZone,
      repeatCount: meetings.repeatCount,
      papersDueOn: meetings.papersDueOn,
      canceled: sql<boolean>`${meetings.canceledAt} is not null`,
    })
    .from(meetings)
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)));
  if (!row) throw ApiError.notFound('Meeting not found');
  return row;
}

/** The deadline and the latest day it may be, as the agenda answer gives them. */
export function papersDueSummary(meeting: PapersDueMeeting) {
  return { papersDueOn: meeting.papersDueOn, papersDueLatestOn: papersDueLatestOn(meeting) };
}

/**
 * Set or clear the meeting's papers deadline, inside the caller's
 * transaction with the meeting locked. The same day as before changes
 * nothing and is not checked again, so an agenda whose meeting has since
 * moved earlier still saves. A day after the meeting's is refused.
 */
export async function setPapersDue(
  tx: Tx,
  actor: AuditActor,
  change: { workspaceId: string; meeting: PaperMeeting; on: string | null },
): Promise<void> {
  const { workspaceId, meeting, on } = change;
  const current = await papersDueMeeting(tx, workspaceId, meeting.id);
  if (current.papersDueOn === on) return;
  if (on !== null && !papersDueAllowed(on, current)) {
    throw ApiError.badRequest(
      'The papers must be due on or before the meeting’s day',
      'papers_due_after_meeting',
    );
  }
  await tx
    .update(meetings)
    .set({ papersDueOn: on })
    .where(and(eq(meetings.id, meeting.id), eq(meetings.workspaceId, workspaceId)));
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'meeting',
    entityId: meeting.id,
    eventType: 'meeting.papers_due_set',
    payload: { title: meeting.title, on },
  });
}
