import { type AuditActor, meetingAttendees, meetings, recordAudit, type Tx } from '@robis/database';
import { and, eq, sql } from 'drizzle-orm';

/**
 * Writes to a meeting that the routes and the demo data share: a reply to
 * it, and its notes saved, each with its audit event, in the caller's
 * transaction. Who may do either is the caller's to check.
 */

/** A person's reply to a meeting: theirs alone, made or changed. */
export async function storeMeetingResponse(
  tx: Tx,
  actor: AuditActor,
  reply: {
    workspaceId: string;
    meeting: { id: string; title: string };
    userId: string;
    response: 'yes' | 'no' | 'maybe';
    at: Date;
  },
) {
  const { workspaceId, meeting, userId, response, at } = reply;
  await tx
    .insert(meetingAttendees)
    .values({ meetingId: meeting.id, userId, response, respondedAt: at })
    .onConflictDoUpdate({
      target: [meetingAttendees.meetingId, meetingAttendees.userId],
      set: { response, respondedAt: at },
    });
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'meeting',
    entityId: meeting.id,
    eventType: 'meeting.responded',
    payload: { title: meeting.title, response },
  });
}

/**
 * Save a meeting's notes over those saved at `basedOn` (null: never saved).
 * The check and the save are one statement: of two saves made at once from
 * the same notes, the second finds them changed. Says whether it saved.
 */
export async function storeMeetingNotes(
  tx: Tx,
  actor: AuditActor & { id: string },
  save: {
    workspaceId: string;
    meetingId: string;
    notes: string;
    basedOn: Date | string | null;
    at: Date;
  },
): Promise<boolean> {
  const { workspaceId, meetingId, notes, basedOn, at } = save;
  const unchanged = sql`${meetings.notesUpdatedAt} is not distinct from ${basedOn}`;
  const saved = await tx
    .update(meetings)
    .set({ notes, notesUpdatedAt: at, notesUpdatedBy: actor.id })
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId), unchanged))
    .returning({ id: meetings.id });
  if (saved.length === 0) return false;
  // What changed, not what it says: the notes stay in the meeting.
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'meeting',
    entityId: meetingId,
    eventType: 'meeting.notes_saved',
    payload: { length: notes.length },
  });
  return true;
}
